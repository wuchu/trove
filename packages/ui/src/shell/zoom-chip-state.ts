export interface ZoomChipState {
  visible: boolean;
  label: string;
}

export function formatZoomPercent(percent: number): string {
  return `${Math.round(percent)}%`;
}

export function zoomChipState(percent: number | null | undefined): ZoomChipState {
  if (typeof percent !== 'number' || !Number.isFinite(percent) || percent === 100) {
    return { visible: false, label: '' };
  }
  return { visible: true, label: formatZoomPercent(percent) };
}
