export interface PhotoRequest {
  src: string;
  label: string;
  card: boolean;
  thumbnail: HTMLElement;
}

export interface ViewerState {
  label: string;
  card: boolean;
  hint: string;
  face: 'front' | 'back';
  photoState: 'idle' | 'loading' | 'ready' | 'failed';
}
