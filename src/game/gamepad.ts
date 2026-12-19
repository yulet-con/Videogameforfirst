// Web Gamepad API helper with Nintendo Switch USB / Pro Controller friendly mapping

export interface GamepadFrame {
  connected: boolean;
  name: string | null;
  moveX: number;
  moveZ: number;
  camX: number;
  camY: number;
  sprint: boolean;
  crouchPressed: boolean;
  jumpPressed: boolean;
  attackPressed: boolean;
  empPressed: boolean;
  cutterPressed: boolean;
  stealthPressed: boolean;
  boostPressed: boolean;
  medkitPressed: boolean;
  shopPressed: boolean;
}

const DEADZONE = 0.16;

function applyDeadzone(val: number): number {
  if (Math.abs(val) < DEADZONE) return 0;
  const sign = val < 0 ? -1 : 1;
  return (sign * (Math.abs(val) - DEADZONE)) / (1 - DEADZONE);
}

export class GamepadController {
  private prevButtons: boolean[] = [];
  private activeIndex: number | null = null;
  private lastConnectedName: string | null = null;
  private onConnectionChange: (name: string | null) => void;
  private boundConnected: (e: GamepadEvent) => void;
  private boundDisconnected: (e: GamepadEvent) => void;

  constructor(onConnectionChange: (name: string | null) => void) {
    this.onConnectionChange = onConnectionChange;

    this.boundConnected = (e: GamepadEvent) => {
      if (this.activeIndex === null) {
        this.activeIndex = e.gamepad.index;
      }
      this.emitName(this.cleanName(e.gamepad.id));
    };

    this.boundDisconnected = (e: GamepadEvent) => {
      if (this.activeIndex === e.gamepad.index) {
        this.activeIndex = null;
        this.prevButtons = [];
        this.emitName(null);
      }
    };

    window.addEventListener('gamepadconnected', this.boundConnected);
    window.addEventListener('gamepaddisconnected', this.boundDisconnected);
  }

  private cleanName(id: string): string {
    if (/057e|nintendo|switch|pro controller|hori|powera/i.test(id)) {
      return 'Mando Nintendo Switch USB';
    }
    const short = id.replace(/\s*\(.*?\)\s*/g, '').trim();
    return short.slice(0, 28) || 'Mando USB';
  }

  private emitName(name: string | null) {
    if (name !== this.lastConnectedName) {
      this.lastConnectedName = name;
      this.onConnectionChange(name);
    }
  }

  public poll(): GamepadFrame {
    const empty: GamepadFrame = {
      connected: false,
      name: null,
      moveX: 0,
      moveZ: 0,
      camX: 0,
      camY: 0,
      sprint: false,
      crouchPressed: false,
      jumpPressed: false,
      attackPressed: false,
      empPressed: false,
      cutterPressed: false,
      stealthPressed: false,
      boostPressed: false,
      medkitPressed: false,
      shopPressed: false,
    };

    if (typeof navigator === 'undefined' || !navigator.getGamepads) return empty;
    const pads = navigator.getGamepads();

    let pad: Gamepad | null = null;
    if (this.activeIndex !== null && pads[this.activeIndex]?.connected) {
      pad = pads[this.activeIndex];
    } else {
      for (const p of pads) {
        if (p && p.connected) {
          pad = p;
          this.activeIndex = p.index;
          break;
        }
      }
    }

    if (!pad) {
      this.emitName(null);
      return empty;
    }

    const name = this.cleanName(pad.id);
    this.emitName(name);

    const btn = (i: number) => Boolean(pad!.buttons[i]?.pressed || (pad!.buttons[i]?.value ?? 0) > 0.5);
    const justPressed = (i: number) => btn(i) && !this.prevButtons[i];

    // Left stick + D-pad left/right/up movement (D-Pad Down toggles crouch!)
    let moveX = applyDeadzone(pad.axes[0] ?? 0);
    let moveZ = applyDeadzone(pad.axes[1] ?? 0);
    if (btn(14)) moveX = -1;
    if (btn(15)) moveX = 1;
    if (btn(12)) moveZ = -1;

    // Right stick camera look
    const camX = applyDeadzone(pad.axes[2] ?? 0);
    const camY = applyDeadzone(pad.axes[3] ?? 0);

    // Note: in browser "standard" mapping:
    // buttons[0] = Bottom face (Switch B) -> Jump
    // buttons[1] = Right face  (Switch A) -> Attack
    // buttons[2] = Left face   (Switch Y) -> EMP
    // buttons[3] = Top face    (Switch X) -> Stealth
    // buttons[4] = L  -> Laser Cutter
    // buttons[5] = R  -> Medkit
    // buttons[6] = ZL -> Sprint (hold)
    // buttons[7] = ZR -> Attack
    // buttons[8] = -  -> Boost / Adrenaline
    // buttons[9] = +  -> Toggle Shop
    // buttons[10] = L3 -> Sprint (hold)
    // buttons[11] = R3 -> Toggle Crouch
    // buttons[13] = D-Pad Down -> Toggle Crouch ("presionar hacia abajo")
    const frame: GamepadFrame = {
      connected: true,
      name,
      moveX,
      moveZ,
      camX,
      camY,
      sprint: btn(6) || btn(10),
      crouchPressed: justPressed(13) || justPressed(11),
      jumpPressed: justPressed(0),
      attackPressed: justPressed(1) || justPressed(7),
      empPressed: justPressed(2),
      stealthPressed: justPressed(3),
      cutterPressed: justPressed(4),
      medkitPressed: justPressed(5),
      boostPressed: justPressed(8),
      shopPressed: justPressed(9),
    };

    // Save button snapshot for next edge-trigger check
    this.prevButtons = pad.buttons.map((b) => Boolean(b.pressed || b.value > 0.5));
    return frame;
  }

  public rumble(strong: number = 0.5, weak: number = 0.35, duration: number = 140) {
    if (this.activeIndex === null || typeof navigator === 'undefined' || !navigator.getGamepads) return;
    const pad = navigator.getGamepads()[this.activeIndex];
    const actuator = (pad as (Gamepad & { vibrationActuator?: { playEffect?: (type: string, opts: object) => Promise<void> } }) | null)?.vibrationActuator;
    if (actuator?.playEffect) {
      actuator
        .playEffect('dual-rumble', {
          startDelay: 0,
          duration,
          strongMagnitude: strong,
          weakMagnitude: weak,
        })
        .catch(() => {});
    }
  }

  public dispose() {
    window.removeEventListener('gamepadconnected', this.boundConnected);
    window.removeEventListener('gamepaddisconnected', this.boundDisconnected);
  }
}
