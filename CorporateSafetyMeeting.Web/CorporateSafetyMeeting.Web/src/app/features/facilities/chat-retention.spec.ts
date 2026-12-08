import { TestBed } from '@angular/core/testing';
import { ChatRetention, RetentionPreview } from './chat-retention';
import { FacilityApi } from './facility-api';
describe('Reviewed chat retention', () => {
  let c: ChatRetention, api: { get: ReturnType<typeof vi.fn>; save: ReturnType<typeof vi.fn> };
  const channel = (id = 1) => ({
    id,
    name: 'Safety discussion',
    active: true,
    facilityPath: 'North / Safety',
    policy: { enabled: true, days: 30, includePrivate: false, version: 2 },
  });
  const preview = () =>
    ({
      sourceId: 1,
      sourceName: 'Safety discussion',
      version: 2,
      days: 30,
      includePrivate: false,
      cutoff: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 600000).toISOString(),
      eligible: 3,
      protected: 1,
      pinned: 1,
      reported: 0,
      acknowledgements: 0,
      hasMore: false,
      token: 'review-token',
      batch: {
        messages: 3,
        images: 0,
        documents: 1,
        bytes: 100,
        revisions: 1,
        reactions: 0,
        notices: 0,
        privateMessages: 0,
      },
    }) satisfies RetentionPreview;
  beforeEach(() => {
    api = { get: vi.fn(), save: vi.fn() };
    TestBed.configureTestingModule({ providers: [{ provide: FacilityApi, useValue: api }] });
    c = TestBed.runInInjectionContext(() => new ChatRetention());
    c.overview.set({ channels: [channel(), channel(2)], pendingFiles: 0, failedFiles: 0 });
    c.selected.set(1);
    c.enabled = true;
    c.days = 30;
  });
  afterEach(() => c.ngOnDestroy());
  it('requires a current preview, acknowledgement, exact phrase and reason before cleanup', async () => {
    c.preview.set(preview());
    await c.apply();
    expect(api.save).not.toHaveBeenCalled();
    c.confirmed = true;
    c.confirmation = 'delete';
    c.cleanupReason = 'Reviewed old content';
    await c.apply();
    expect(api.save).not.toHaveBeenCalled();
    c.confirmation = 'REMOVE CONTENT';
    c.days = 7;
    await c.apply();
    expect(api.save).not.toHaveBeenCalled();
    c.days = 30;
    c.now.set(Date.now() + 700000);
    await c.apply();
    expect(api.save).not.toHaveBeenCalled();
  });
  it('discards a late preview after changing conversation', async () => {
    let finish!: (p: RetentionPreview) => void;
    api.save.mockReturnValue(new Promise((r) => (finish = r)));
    api.get.mockResolvedValue([]);
    const pending = c.buildPreview();
    c.busy.set(false);
    await c.select(2);
    finish(preview());
    await pending;
    expect(c.preview()).toBeNull();
  });
  it('saving a policy never calls cleanup and invalidates the old preview', async () => {
    c.preview.set(preview());
    c.days = 90;
    c.policyReason = 'Keep a longer history';
    api.save.mockResolvedValue({});
    api.get.mockImplementation((p: string) =>
      Promise.resolve(
        p.endsWith('/history')
          ? []
          : {
              channels: [{ ...channel(), policy: { ...channel().policy, days: 90, version: 3 } }],
              pendingFiles: 0,
              failedFiles: 0,
            },
      ),
    );
    await c.save();
    expect(api.save.mock.calls.map((x) => x[0])).toEqual(['facility-chat/retention/1/policy']);
    expect(c.preview()).toBeNull();
  });
  it('preserves the original token after an uncertain response so a retry cannot delete another batch', async () => {
    c.preview.set(preview());
    c.confirmed = true;
    c.confirmation = 'REMOVE CONTENT';
    c.cleanupReason = 'Reviewed old content';
    api.save.mockRejectedValue({ status: 0 });
    await c.apply();
    expect(c.preview()?.token).toBe('review-token');
    await c.apply();
    expect(api.save.mock.calls[0][1]).toEqual(api.save.mock.calls[1][1]);
  });
  it('clears a stale preview and private aggregate details after permission loss', async () => {
    c.preview.set(preview());
    c.confirmed = true;
    c.confirmation = 'REMOVE CONTENT';
    c.cleanupReason = 'Reviewed old content';
    api.save.mockRejectedValue({ status: 409 });
    await c.apply();
    expect(c.preview()).toBeNull();
    c.preview.set(preview());
    api.get.mockRejectedValue({ status: 403 });
    await c.refresh();
    expect(c.overview()).toBeNull();
    expect(c.history()).toEqual([]);
    expect(c.preview()).toBeNull();
  });
  it('requires a new preview when another administrator changes the saved policy', async () => {
    c.preview.set(preview());
    c.confirmed = true;
    api.get.mockImplementation((p: string) =>
      Promise.resolve(
        p.endsWith('/history')
          ? []
          : {
              channels: [
                { ...channel(), policy: { ...channel().policy, version: 3, includePrivate: true } },
              ],
              pendingFiles: 0,
              failedFiles: 0,
            },
      ),
    );
    await c.refresh();
    expect(c.preview()).toBeNull();
    expect(c.confirmed).toBe(false);
    expect(c.includePrivate).toBe(true);
  });
});
