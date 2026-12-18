export type PendingScan = {
  text: string;
  profileId: string;
  photoDataUrl: string | null;
  source: "photo" | "pdf" | "manual";
};

let pending: PendingScan | null = null;

export function setPendingScan(value: PendingScan | null): void {
  pending = value;
}

export function peekPendingScan(): PendingScan | null {
  return pending;
}
