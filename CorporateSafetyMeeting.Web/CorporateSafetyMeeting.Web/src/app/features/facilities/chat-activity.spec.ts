import { ChatActivityClient, ChatActivityContext } from './chat-activity';

describe('Chat activity lifecycle', () => {
  let activity: ChatActivityClient,
    context: ChatActivityContext,
    handlers: Map<string, (v: any) => void>,
    hub: any;
  const frame = (channelId = 10, typing = 6000) => ({
    channelId,
    available: true,
    viewerCount: 2,
    people: [
      { employeeId: 1, employeeName: 'You', typingForMilliseconds: 0 },
      { employeeId: 2, employeeName: 'Mira', typingForMilliseconds: typing },
    ],
  });
  beforeEach(() => {
    vi.useFakeTimers();
    context = { channelId: 10, employeeId: 1, visible: true, canType: true };
    handlers = new Map();
    hub = {
      state: 'Connected',
      invoke: vi.fn().mockResolvedValue(undefined),
      on: vi.fn((name, fn) => handlers.set(name, fn)),
      off: vi.fn((name) => handlers.delete(name)),
    };
    activity = new ChatActivityClient(() => context);
    activity.attach(hub);
  });
  afterEach(() => {
    activity.destroy();
    vi.useRealTimers();
  });
  it('ignores late activity from a previous conversation and deduplicates the current user from labels', async () => {
    await activity.sync();
    handlers.get('ActivityChanged')!(frame());
    expect(activity.viewingLabel()).toContain('Mira');
    expect(activity.viewingLabel()).not.toContain('You');
    context.channelId = 20;
    await activity.sync();
    expect(activity.snapshot()).toBeNull();
    handlers.get('ActivityChanged')!(frame(10));
    expect(activity.snapshot()).toBeNull();
    handlers.get('ActivityChanged')!(frame(20));
    expect(activity.typingLabel()).toBe('Mira is typing…');
  });
  it('expires typing locally and clears stale viewer information when updates stop', async () => {
    await activity.sync();
    handlers.get('ActivityChanged')!(frame(10, 1000));
    await vi.advanceTimersByTimeAsync(1001);
    expect(activity.typingLabel()).toBe('');
    expect(activity.snapshot()).not.toBeNull();
    await vi.advanceTimersByTimeAsync(21000);
    expect(activity.snapshot()).toBeNull();
  });
  it('throttles typing pulses and sends only channel ID and a boolean, then stops after input ends', async () => {
    await activity.sync();
    activity.input(true);
    activity.input(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(
      hub.invoke.mock.calls.filter((x: any[]) => x[0] === 'SetTyping' && x[2] === true),
    ).toEqual([['SetTyping', 10, true]]);
    await vi.advanceTimersByTimeAsync(2000);
    activity.input(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(
      hub.invoke.mock.calls.filter((x: any[]) => x[0] === 'SetTyping' && x[2] === true),
    ).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(3001);
    expect(hub.invoke).toHaveBeenLastCalledWith('SetTyping', 10, false);
  });
  it('leaves when hidden and ignores frames until the conversation becomes visible again', async () => {
    await activity.sync();
    handlers.get('ActivityChanged')!(frame());
    context.visible = false;
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(1);
    expect(hub.invoke).toHaveBeenCalledWith('ViewChannel', null);
    expect(activity.snapshot()).toBeNull();
    handlers.get('ActivityChanged')!(frame());
    expect(activity.snapshot()).toBeNull();
    context.visible = true;
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(1);
    expect(hub.invoke).toHaveBeenLastCalledWith('ViewChannel', 10);
  });
  it('does not publish queued typing after a pending channel join loses focus or permission', async () => {
    let finish!: () => void;
    hub.invoke.mockImplementation((name: string) =>
      name === 'ViewChannel' ? new Promise<void>((r) => (finish = r)) : Promise.resolve(),
    );
    const pending = activity.sync();
    activity.input(true);
    activity.stopTyping();
    context.canType = false;
    finish();
    await pending;
    await vi.advanceTimersByTimeAsync(1);
    expect(hub.invoke.mock.calls.some((x: any[]) => x[0] === 'SetTyping' && x[2] === true)).toBe(
      false,
    );
  });
  it('clears indicators on disconnect and removes timers/listeners when leaving the page', async () => {
    await activity.sync();
    handlers.get('ActivityChanged')!(frame());
    hub.state = 'Reconnecting';
    activity.reset();
    expect(activity.snapshot()).toBeNull();
    handlers.get('ActivityChanged')!(frame());
    expect(activity.snapshot()).toBeNull();
    hub.state = 'Connected';
    await activity.sync(true);
    activity.destroy();
    expect(handlers.has('ActivityChanged')).toBe(false);
    expect(hub.invoke).toHaveBeenLastCalledWith('ViewChannel', null);
    const calls = hub.invoke.mock.calls.length;
    await vi.advanceTimersByTimeAsync(40000);
    expect(hub.invoke).toHaveBeenCalledTimes(calls);
  });
});
