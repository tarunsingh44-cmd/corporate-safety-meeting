import { ElementRef } from '@angular/core';
import { MediaTileComponent } from './media-tile';

describe('Media tile playback', () => {
  it('does not offer playback for an empty listen-only preview', () => {
    const tile = new MediaTileComponent(); const video = { srcObject: null, muted: false, play: vi.fn() };
    tile.video = new ElementRef(video as unknown as HTMLVideoElement); tile.local = true;
    tile.stream = { getTracks: () => [] } as unknown as MediaStream; tile.ngAfterViewInit();
    expect(video.muted).toBe(true); expect(video.play).not.toHaveBeenCalled(); expect(tile.blocked()).toBe(false);
  });
  it('offers an explicit retry for blocked autoplay and removes it after playback starts', async () => {
    const tile = new MediaTileComponent(); const video = { srcObject: null, muted: false, play: vi.fn().mockRejectedValue(new DOMException('blocked', 'NotAllowedError')) };
    tile.video = new ElementRef(video as unknown as HTMLVideoElement); tile.stream = { getTracks: () => [{}] } as unknown as MediaStream;
    tile.ngAfterViewInit(); await Promise.resolve(); await Promise.resolve(); expect(tile.blocked()).toBe(true);
    video.play.mockResolvedValue(undefined); tile.play(); await Promise.resolve(); expect(tile.blocked()).toBe(false);
    tile.ngOnDestroy(); expect(video.srcObject).toBeNull();
  });
});
