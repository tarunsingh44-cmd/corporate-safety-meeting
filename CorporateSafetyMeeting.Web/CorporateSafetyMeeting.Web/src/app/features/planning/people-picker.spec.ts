import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PeoplePicker, PickerPerson } from './people-picker';
import { FacilityChoice } from '../../core/services/facility-options.service';

const people: PickerPerson[] = [
  { employeeId: 1, employeeName: 'Asha Rao', employeeCode: 'E1', facilityIds: [10] },
  { employeeId: 2, employeeName: 'Ben Ortiz', employeeCode: 'E2', facilityIds: [11] },
  { employeeId: 3, employeeName: 'Chen Li', employeeCode: 'E3', facilityIds: [20] },
  { employeeId: 4, employeeName: 'Dana Ray', employeeCode: 'X4', facilityIds: [] },
];
const facilities: FacilityChoice[] = [
  { id: 10, name: 'Plant', path: 'Plant', active: true, ancestorIds: [], typeName: 'Site' },
  { id: 11, name: 'Line 1', path: 'Plant / Line 1', active: true, ancestorIds: [10], typeName: 'Area' },
  { id: 20, name: 'Office', path: 'Office', active: true, ancestorIds: [], typeName: 'Site' },
  { id: 30, name: 'Closed', path: 'Closed', active: false, ancestorIds: [], typeName: 'Site' },
];

@Component({
  standalone: true, imports: [PeoplePicker],
  template: `<app-people-picker key="t" [people]="people" [facilities]="facilities" [unavailable]="taken" [(selected)]="selected" />`,
})
class Host {
  people = people; facilities = facilities;
  taken = new Map([[2, 'Host']]);
  selected = signal<number[]>([]);
}

describe('PeoplePicker', () => {
  function setup() {
    const fixture = TestBed.createComponent(Host); fixture.detectChanges();
    const picker = fixture.debugElement.children[0].componentInstance as PeoplePicker;
    return { fixture, picker, host: fixture.componentInstance, root: fixture.nativeElement as HTMLElement };
  }

  it('searches by name or code and filters by facility including child facilities', () => {
    const { picker } = setup();
    picker.search.set('ra'); expect(picker.visible().map(p => p.employeeId)).toEqual([1, 4]);
    picker.search.set('x4'); expect(picker.visible().map(p => p.employeeId)).toEqual([4]);
    picker.search.set(''); picker.facility.set(10); expect(picker.visible().map(p => p.employeeId)).toEqual([1, 2]);
    expect(picker.activeFacilities().map(f => f.id)).toEqual([10, 11, 20]);
  });

  it('selects everyone shown except unavailable people, keeps earlier picks and writes back to the parent', () => {
    const { picker, host, fixture, root } = setup();
    picker.toggle(3, true); picker.facility.set(10); picker.selectShown();
    expect(host.selected()).toEqual([3, 1]);
    fixture.detectChanges();
    expect(root.querySelector('.picked')?.textContent).toContain('2 selected');
    const boxes = Array.from(root.querySelectorAll<HTMLInputElement>('input[type=checkbox]'));
    expect(boxes.map(b => [b.checked, b.disabled])).toEqual([[true, false], [false, true]]);
    expect(root.textContent).toContain('Host');
    picker.toggle(1, false); expect(host.selected()).toEqual([3]);
    picker.selected.set([]); expect(host.selected()).toEqual([]);
  });

  it('ticks a person from the checkbox and says when nobody matches', () => {
    const { fixture, host, root, picker } = setup();
    const box = root.querySelector<HTMLInputElement>('input[type=checkbox]')!;
    box.checked = true; box.dispatchEvent(new Event('change'));
    expect(host.selected()).toEqual([1]);
    picker.search.set('nobody'); fixture.detectChanges();
    expect(root.querySelector('.none')?.textContent).toContain('No one matches this search.');
  });
});
