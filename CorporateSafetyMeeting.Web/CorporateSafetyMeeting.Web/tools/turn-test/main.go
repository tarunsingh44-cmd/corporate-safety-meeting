// Local test fixture only. All listeners and relay permissions are restricted to loopback.
package main

import (
	"crypto/hmac"
	"crypto/sha1"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"sync/atomic"
	"time"

	"github.com/pion/turn/v5"
)

const realm = "csm.local.test"

func credentialKey(username, secret string, now time.Time) ([]byte, bool) {
	parts := strings.Split(username, ":")
	if len(parts) != 2 {
		return nil, false
	}
	expiry, err := strconv.ParseInt(parts[0], 10, 64)
	employee, employeeError := strconv.ParseInt(parts[1], 10, 32)
	if err != nil || employeeError != nil || employee <= 0 || expiry <= now.Unix() || expiry > now.Add(13*time.Hour).Unix() {
		return nil, false
	}
	mac := hmac.New(sha1.New, []byte(secret))
	_, _ = mac.Write([]byte(username))
	password := base64.StdEncoding.EncodeToString(mac.Sum(nil))
	return turn.GenerateAuthKey(username, realm, password), true
}

func loopbackOnly(client net.Addr, peer net.IP) bool {
	host, _, err := net.SplitHostPort(client.String())
	source := net.ParseIP(host)
	return err == nil && source != nil && source.IsLoopback() && peer.Equal(net.IPv4(127, 0, 0, 1))
}

func run() error {
	secret := os.Getenv("CSM_TURN_TEST_SECRET")
	if len(secret) < 32 {
		return errors.New("CSM_TURN_TEST_SECRET must contain at least 32 characters")
	}
	tcp, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		return err
	}
	defer tcp.Close()
	port := tcp.Addr().(*net.TCPAddr).Port
	udp, err := net.ListenPacket("udp4", fmt.Sprintf("127.0.0.1:%d", port))
	if err != nil {
		return err
	}
	defer udp.Close()
	var allocations atomic.Int64
	generator := func() *turn.RelayAddressGeneratorStatic {
		return &turn.RelayAddressGeneratorStatic{RelayAddress: net.IPv4(127, 0, 0, 1), Address: "127.0.0.1"}
	}
	server, err := turn.NewServer(turn.ServerConfig{
		Realm: realm,
		AuthHandler: func(request *turn.RequestAttributes) (string, []byte, bool) {
			key, valid := credentialKey(request.Username, secret, time.Now())
			_ = json.NewEncoder(os.Stdout).Encode(map[string]any{"event": "authentication", "validIdentity": valid})
			return request.Username, key, valid
		},
		QuotaHandler: func(_, _ string, _ net.Addr) bool { return allocations.Load() < 64 },
		EventHandler: turn.EventHandler{
			OnAllocationCreated: func(_, _ net.Addr, _, _, _ string, _ net.Addr, _ int) {
				allocations.Add(1)
				_ = json.NewEncoder(os.Stdout).Encode(map[string]any{"event": "allocation", "active": allocations.Load()})
			},
			OnAllocationDeleted: func(_, _ net.Addr, _, _, _ string) { allocations.Add(-1) },
		},
		PacketConnConfigs: []turn.PacketConnConfig{{PacketConn: udp, RelayAddressGenerator: generator(), PermissionHandler: loopbackOnly}},
		ListenerConfigs:   []turn.ListenerConfig{{Listener: tcp, RelayAddressGenerator: generator(), PermissionHandler: loopbackOnly}},
	})
	if err != nil {
		return err
	}
	defer server.Close()
	if err = json.NewEncoder(os.Stdout).Encode(map[string]any{"ready": true, "port": port, "realm": realm}); err != nil {
		return err
	}
	// Closing the parent pipe also stops the fixture, including when the test runner crashes.
	done := make(chan struct{})
	go func() { _, _ = io.Copy(io.Discard, os.Stdin); close(done) }()
	interrupts := make(chan os.Signal, 1)
	signal.Notify(interrupts, os.Interrupt)
	defer signal.Stop(interrupts)
	select {
	case <-done:
	case <-interrupts:
	}
	return nil
}

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
