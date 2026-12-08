package main

import (
	"bytes"
	"net"
	"strconv"
	"testing"
	"time"
)

func TestCredentialsRejectExpiredFutureAndMalformedIdentities(t *testing.T) {
	now := time.Unix(1800000000, 0)
	secret := "synthetic-secret-for-isolated-relay-tests"
	for _, username := range []string{"", "guest", "0:1", "1800000000:1", "1800050000:1", "1800000600:0", "1800000600:-1", "1800000600:employee", "1800000600:1:extra"} {
		if _, ok := credentialKey(username, secret, now); ok {
			t.Fatalf("accepted invalid identity %q", username)
		}
	}
	username := strconv.FormatInt(now.Add(time.Hour).Unix(), 10) + ":31"
	key, ok := credentialKey(username, secret, now)
	other, _ := credentialKey(username, secret+"different", now)
	if !ok || len(key) == 0 || bytes.Equal(key, other) {
		t.Fatal("credential must be scoped to the configured secret")
	}
}

func TestPermissionsCannotRelayOutsideLoopback(t *testing.T) {
	local := &net.UDPAddr{IP: net.IPv4(127, 0, 0, 1), Port: 40000}
	remote := &net.UDPAddr{IP: net.IPv4(192, 0, 2, 1), Port: 40000}
	if !loopbackOnly(local, net.IPv4(127, 0, 0, 1)) {
		t.Fatal("local test relay must work")
	}
	for _, peer := range []net.IP{net.IPv4(192, 0, 2, 1), net.IPv4(10, 0, 0, 1), net.IPv4(169, 254, 169, 254), net.IPv4(224, 0, 0, 1), net.IPv4zero} {
		if loopbackOnly(local, peer) {
			t.Fatal("non-loopback peer accepted")
		}
	}
	if loopbackOnly(remote, net.IPv4(127, 0, 0, 1)) {
		t.Fatal("non-loopback client accepted")
	}
}
