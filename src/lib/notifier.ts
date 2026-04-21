export type DispatchPayload = {
  toClinicId: string;
  title: string;
  message: string;
  scanId?: string;
};

export type DispatchResult =
  | { ok: true; providerId: string }
  | { ok: false; error: string };

export async function dispatchSmsToClinic(
  payload: DispatchPayload
): Promise<DispatchResult> {
  // Simulate ~120 ms provider latency.
  await new Promise((r) => setTimeout(r, 120));

  try {
    // eslint-disable-next-line no-console
    console.log(
      `[notifier] 📲 clinic=${payload.toClinicId} scan=${payload.scanId ?? "n/a"} :: ${payload.title}`
    );
    return { ok: true, providerId: `stub_${Date.now()}` };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}
