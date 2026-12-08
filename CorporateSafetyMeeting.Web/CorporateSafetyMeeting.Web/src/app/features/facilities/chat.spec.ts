import { ActivatedRoute } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { FacilityChat } from './chat';
import { FacilityApi } from './facility-api';
import { AuthService } from '../../core/services/auth.service';
import { Conversation } from './facility-models';
describe('Facility chat state', () => {
  let c: FacilityChat;
  let api: {
    get: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
    image: ReturnType<typeof vi.fn>;
  };
  const page = (id = 1) =>
    ({
      channel: { id, name: 'Team', kind: 'Discussion' },
      permissions: ['read', 'send'],
      restriction: null,
      messages: [],
      pins: [],
      hasMore: false,
      nextBefore: null,
      members: [],
      memberCount: 2,
    }) as unknown as Conversation;
  beforeEach(() => {
    api = { get: vi.fn(), save: vi.fn(), image: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: {} },
        { provide: FacilityApi, useValue: api },
        { provide: AuthService, useValue: { isAdministrator: () => false, user: signal(null) } },
      ],
    });
    c = TestBed.runInInjectionContext(() => new FacilityChat());
  });
  afterEach(() => c.ngOnDestroy());
  it('does not show a late response from a previously selected channel', async () => {
    let finish!: (v: Conversation) => void;
    api.get.mockImplementation((path: string) =>
      path.includes('/1/') ? new Promise((r) => (finish = r)) : Promise.resolve(page(2)),
    );
    const old = c.select(1);
    await c.select(2);
    finish(page(1));
    await old;
    expect(c.selected()).toBe(2);
    expect(c.conversation()?.channel.id).toBe(2);
  });
  it('clears messages, image drafts and notices when access is revoked', async () => {
    c.selected.set(1);
    c.conversation.set(page());
    c.body = 'Private draft';
    c.files.set([{ id: 'image', name: 'x', size: 1, width: 1, height: 1 }]);
    api.get.mockImplementation((path: string) =>
      Promise.resolve(path.endsWith('/channels') ? { employeeId: 2, channels: [] } : []),
    );
    await c.refresh();
    expect(c.conversation()).toBeNull();
    expect(c.body).toBe('');
    expect(c.files()).toEqual([]);
    expect(c.notices()).toEqual([]);
  });
  it('retries an uncertain send with the original client identifier and content', async () => {
    c.selected.set(1);
    c.conversation.set(page());
    c.body = 'One message';
    api.save.mockRejectedValue({ status: 0 });
    await c.send();
    const original = api.save.mock.calls[0][1];
    expect(c.pending()).not.toBeNull();
    c.body = 'Changed outside the UI';
    await c.send();
    expect(api.save.mock.calls[1][1]).toEqual(original);
  });
  it('keeps a rejected announcement draft editable so the audience can be reviewed again', async () => {
    c.selected.set(1);
    c.conversation.set(page());
    c.body = 'Notice';
    api.save.mockRejectedValue({ status: 409, error: { message: 'Review the current audience' } });
    await c.send();
    expect(c.pending()).toBeNull();
    expect(c.body).toBe('Notice');
    expect(c.error()).toContain('audience');
  });
  it('does not mark a filtered or older conversation as read', async () => {
    c.selected.set(1);
    c.conversation.set({ ...page(), messages: [{ id: 50 }] as any });
    c.query = 'search';
    await c.markRead();
    c.query = '';
    c.older.set(true);
    await c.markRead();
    expect(api.save).not.toHaveBeenCalled();
  });
  it('requires publish rights for announcements and reply rights for a reply', () => {
    c.conversation.set({
      ...page(),
      channel: { ...page().channel, kind: 'Announcements' },
      permissions: ['read', 'send', 'reply'],
    });
    expect(c.canCompose()).toBe(false);
    c.reply.set({ id: 1 } as any);
    expect(c.canCompose()).toBe(true);
  });
  it('removes cached moderation evidence when a role changes but channel reading remains', async () => {
    c.selected.set(1);
    c.conversation.set({ ...page(), permissions: ['read', 'send', 'moderate'] });
    c.moderation.set({
      reports: [{ snapshotBody: 'Reported private content' } as any],
      restrictions: [],
    });
    c.action.set({ kind: 'resolve' });
    api.get.mockResolvedValue(page());
    await c.loadMessages();
    expect(c.conversation()?.channel.id).toBe(1);
    expect(c.moderation()).toBeNull();
    expect(c.action()).toBeNull();
  });
  it('queues a live refresh that arrives while an earlier snapshot is loading', async () => {
    vi.useFakeTimers();
    try {
      let complete!: (value: unknown) => void;
      let requests = 0;
      api.get.mockImplementation((path: string) => {
        if (path.endsWith('/channels') && ++requests === 1)
          return new Promise((r) => (complete = r));
        return Promise.resolve(path.endsWith('/channels') ? { employeeId: 2, channels: [] } : []);
      });
      const initial = c.refresh();
      await c.refresh();
      complete({ employeeId: 2, channels: [] });
      await initial;
      await vi.advanceTimersByTimeAsync(200);
      expect(requests).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('checks documents through the document endpoint and keeps them separate from image previews', async () => {
    c.selected.set(1);
    api.save.mockResolvedValue({
      id: 'document',
      name: 'Safety.pdf',
      kind: 'Document',
      scanStatus: 'Passed',
      size: 100,
      width: 0,
      height: 0,
    });
    const input = document.createElement('input');
    Object.defineProperty(input, 'files', { value: [new File(['PDF'], 'Safety.pdf')] });
    await c.upload({ target: input } as unknown as Event, true);
    expect(api.save).toHaveBeenCalledWith(
      'facility-chat/channels/1/documents',
      expect.any(FormData),
    );
    expect(c.files()[0].kind).toBe('Document');
    expect(c.uploadStatus()).toBe('');
  });
  it('does not attach a late document response after channel access changes', async () => {
    c.selected.set(1);
    let finish!: (v: unknown) => void;
    api.save.mockImplementation(() => new Promise((r) => (finish = r)));
    const input = document.createElement('input');
    Object.defineProperty(input, 'files', { value: [new File(['PDF'], 'Safety.pdf')] });
    const request = c.upload({ target: input } as unknown as Event, true);
    expect(c.uploadStatus()).toContain('Checking');
    c.selected.set(null);
    finish({
      id: 'old-document',
      name: 'Safety.pdf',
      kind: 'Document',
      size: 100,
      width: 0,
      height: 0,
    });
    await request;
    expect(c.files()).toEqual([]);
    expect(c.busy()).toBe(false);
  });
  it('leaves failed scans out of the draft and rejects unsupported filenames before uploading', async () => {
    c.selected.set(1);
    const input = document.createElement('input');
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [new File(['bad'], 'Legacy.doc')],
    });
    await c.upload({ target: input } as unknown as Event, true);
    expect(api.save).not.toHaveBeenCalled();
    Object.defineProperty(input, 'files', { value: [new File(['PDF'], 'Safety.pdf')] });
    api.save.mockRejectedValue({
      error: { message: 'Document checking could not approve this file.' },
    });
    await c.upload({ target: input } as unknown as Event, true);
    expect(c.files()).toEqual([]);
    expect(c.error()).toContain('could not approve');
  });
});
