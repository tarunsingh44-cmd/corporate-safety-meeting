import { TestBed } from '@angular/core/testing';
import { ChatGroups, GroupDetail } from './chat-groups';
import { FacilityApi } from './facility-api';
describe('Private group controls', () => {
  let c: ChatGroups, api: { get: ReturnType<typeof vi.fn>; save: ReturnType<typeof vi.fn> };
  const group = (id = 1, version = 2) =>
    ({
      id,
      name: 'Inspection team',
      active: true,
      version,
      role: 'Owner',
      sourceName: 'Safety',
      sourceChannelId: 9,
      canManage: true,
      members: [
        { employeeId: 1, employeeName: 'Owner', role: 'Owner', available: true, joinedOn: '' },
      ],
    }) as GroupDetail;
  beforeEach(() => {
    api = { get: vi.fn(), save: vi.fn() };
    TestBed.configureTestingModule({ providers: [{ provide: FacilityApi, useValue: api }] });
    c = TestBed.runInInjectionContext(() => new ChatGroups());
    c.employeeId = 1;
  });
  afterEach(() => c.ngOnDestroy());
  it('does not show a late group response after switching selection', async () => {
    let finish!: (g: GroupDetail) => void;
    api.get.mockImplementation((p: string) =>
      p.endsWith('/1') ? new Promise((r) => (finish = r)) : Promise.resolve(group(2)),
    );
    const old = c.select(1);
    await c.select(2);
    finish(group(1));
    await old;
    expect(c.detail()?.id).toBe(2);
  });
  it('requires explicit history confirmation before creating or adding', async () => {
    c.sourceId = 9;
    c.name = 'Inspection';
    c.memberIds = [2];
    await c.create();
    expect(api.save).not.toHaveBeenCalled();
    c.detail.set(group());
    c.prepare('add', 'Add colleague?', 2);
    await c.apply();
    expect(api.save).not.toHaveBeenCalled();
  });
  it('sends the reviewed version and target and refreshes after a change', async () => {
    c.detail.set(group());
    c.selected.set(1);
    c.prepare('role', 'Promote colleague?', 2, 'Manager');
    api.save.mockResolvedValue(true);
    api.get.mockImplementation((p: string) =>
      Promise.resolve(p.endsWith('/groups') ? [group(1, 3)] : group(1, 3)),
    );
    await c.apply();
    expect(api.save).toHaveBeenCalledWith(
      'facility-chat/groups/1/change',
      expect.objectContaining({ version: 2, action: 'role', employeeId: 2, role: 'Manager' }),
    );
    expect(c.pending()).toBeNull();
    expect(c.detail()?.version).toBe(3);
  });
  it('clears a confirmation after another manager changes the group', async () => {
    c.selected.set(1);
    c.detail.set(group());
    c.prepare('transfer', 'Transfer?', 2);
    api.get.mockImplementation((p: string) =>
      Promise.resolve(p.endsWith('/groups') ? [group(1, 3)] : group(1, 3)),
    );
    await c.refresh();
    expect(c.pending()).toBeNull();
    expect(c.detail()?.version).toBe(3);
  });
  it('removes member details and candidates when group access is lost', async () => {
    c.selected.set(1);
    c.detail.set(group());
    c.candidates.set([{ employeeId: 2, employeeName: 'Private colleague', employeeCode: 'E2' }]);
    c.prepare('remove', 'Remove?', 2);
    api.get.mockResolvedValue([]);
    await c.refresh();
    expect(c.detail()).toBeNull();
    expect(c.candidates()).toEqual([]);
    expect(c.pending()).toBeNull();
  });
  it('keeps a member leave confirmation when an unchanged group refreshes', async () => {
    const member = {...group(), role: 'Member', canManage: false};
    c.selected.set(1); c.detail.set(member); c.prepare('leave', 'Leave group?');
    api.get.mockImplementation((p: string) => Promise.resolve(p.endsWith('/groups') ? [member] : member));
    await c.refresh();
    expect(c.pending()?.action).toBe('leave');
  });
  it('discards late candidate results from a different source', async () => {
    let finish!: (v: unknown) => void;
    api.get.mockImplementation((p: string) =>
      p.endsWith('/9')
        ? new Promise((r) => (finish = r))
        : Promise.resolve({ people: [], count: 0 }),
    );
    const old = c.loadCandidates(9);
    await c.loadCandidates(10);
    finish({
      people: [{ employeeId: 2, employeeName: 'Previous source', employeeCode: 'E2' }],
      count: 1,
    });
    await old;
    expect(c.candidates()).toEqual([]);
  });
});
