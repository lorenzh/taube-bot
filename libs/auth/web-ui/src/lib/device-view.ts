/** A signed-in device as the list shows it; the smart component reads the user agent and formats the time. */
export interface DeviceView {
  readonly id: string;
  /** Browser of the device, e.g. "Chrome"; `null` when the user agent does not tell. */
  readonly browser: string | null;
  /** Operating system, e.g. "Android". */
  readonly system: string | null;
  /** Name of the passkey that signed in. */
  readonly passkeyName: string | null;
  readonly lastActiveLabel: string;
  /** The device that asks. */
  readonly current: boolean;
}
