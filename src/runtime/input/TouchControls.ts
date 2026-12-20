import { touchTexts } from '../../content/texts';
import { PlayerRole } from '../../core/ai/AiTypes';
import { touchAimDrag, virtualStick } from '../../core/input/TouchStick';
import type { Player } from '../players/Player';
import type { PlayerCommands } from './PlayerInput';
import './touchControls.css';

const STICK_RADIUS = 56;
const AIM_DRAG_RADIUS = 46;

type LogicalAction = 'pass' | 'lofted' | 'shoot' | 'tackle' | 'switch';

interface ActiveButton {
  readonly pointerId: number;
  readonly action: LogicalAction;
  readonly startX: number;
  readonly startY: number;
  readonly element: HTMLButtonElement;
  aim: { readonly x: number; readonly y: number } | undefined;
}

/** Context of the player currently steered by touch, used to label the right-thumb buttons. */
export interface TouchContext {
  readonly hasBall: boolean;
  readonly canHeadBall: boolean;
  readonly canBicycleKick: boolean;
  readonly isKeeper: boolean;
}

/**
 * Dual-thumb mobile controls:
 * - Left half: floating virtual joystick with auto-sprint near the outer rim.
 * - Right side: 2–3 context-aware buttons (Pass, Shoot, Loft with ball; Switch, Tackle without).
 *   Dragging your right thumb while holding Pass, Loft or Shoot aims independently while running.
 */
export class TouchControls {
  private readonly root: HTMLElement;
  private readonly stick: HTMLElement;
  private readonly knob: HTMLElement;
  private readonly primaryBtn: HTMLButtonElement;
  private readonly secondaryBtn: HTMLButtonElement;
  private readonly tertiaryBtn: HTMLButtonElement;

  private stickPointer: number | undefined;
  private stickOriginX = 96;
  private stickOriginY = 0;
  private moveX = 0;
  private moveY = 0;
  private sprint = false;

  private readonly activeButtons = new Map<number, ActiveButton>();
  private pressed = new Set<LogicalAction>();
  private held = new Set<LogicalAction>();
  /** Kept through the release frame so a dragged pass/shot fires in the dragged direction. */
  private aimX: number | undefined;
  private aimY: number | undefined;
  private clearAimAfterRead = false;

  private context: TouchContext = {
    hasBall: false,
    canHeadBall: false,
    canBicycleKick: false,
    isKeeper: false,
  };

  constructor(
    overlay: HTMLElement,
    actions: { readonly onSwitchCamera: () => void; readonly onOpenTeams: () => void },
  ) {
    this.root = document.createElement('div');
    this.root.className = 'touch-controls';
    this.root.hidden = true;

    const stickZone = document.createElement('div');
    stickZone.className = 'touch-controls__stick-zone';
    this.stick = document.createElement('div');
    this.stick.className = 'touch-stick';
    this.knob = document.createElement('div');
    this.knob.className = 'touch-stick__knob';
    this.stick.append(this.knob);

    const buttons = document.createElement('div');
    buttons.className = 'touch-controls__buttons';
    this.primaryBtn = this.makeButton('touch-btn touch-btn--primary', () => this.primaryAction());
    this.secondaryBtn = this.makeButton('touch-btn touch-btn--secondary', () =>
      this.secondaryAction(),
    );
    this.tertiaryBtn = this.makeButton('touch-btn touch-btn--tertiary', () => this.tertiaryAction());
    buttons.append(this.secondaryBtn, this.primaryBtn, this.tertiaryBtn);

    const topBar = document.createElement('div');
    topBar.className = 'touch-controls__top';
    const cameraBtn = document.createElement('button');
    cameraBtn.type = 'button';
    cameraBtn.className = 'touch-pill';
    cameraBtn.textContent = touchTexts.camera;
    cameraBtn.addEventListener('click', () => actions.onSwitchCamera());
    const teamsBtn = document.createElement('button');
    teamsBtn.type = 'button';
    teamsBtn.className = 'touch-pill';
    teamsBtn.textContent = touchTexts.teams;
    teamsBtn.addEventListener('click', () => actions.onOpenTeams());
    topBar.append(cameraBtn, teamsBtn);

    this.root.append(stickZone, this.stick, buttons, topBar);
    overlay.append(this.root);

    this.bindStick(stickZone);
    this.placeRestingStick();
    window.addEventListener('resize', () => {
      if (this.stickPointer === undefined) {
        this.placeRestingStick();
      }
    });
    this.refreshLabels();
  }

  /** Shows or hides the touch overlay. Resets any held inputs when hidden. */
  setVisible(visible: boolean): void {
    if (this.root.hidden === !visible) {
      return;
    }
    this.root.hidden = !visible;
    if (visible) {
      this.placeRestingStick();
    } else {
      this.resetAll();
    }
  }

  /** Updates button labels to match the steered player's current situation. */
  syncPlayer(player: Player | undefined): void {
    if (!player) {
      return;
    }
    const next: TouchContext = {
      hasBall: player.hasBall,
      canHeadBall: player.canHeadBall,
      canBicycleKick: player.canBicycleKick,
      isKeeper: player.role === PlayerRole.Goalkeeper,
    };
    if (
      next.hasBall !== this.context.hasBall ||
      next.canHeadBall !== this.context.canHeadBall ||
      next.canBicycleKick !== this.context.canBicycleKick ||
      next.isKeeper !== this.context.isKeeper
    ) {
      this.context = next;
      this.refreshLabels();
    }
  }

  /** Reads the current touch commands for this frame and clears one-frame presses. */
  read(): PlayerCommands {
    const commands: PlayerCommands = {
      moveX: this.moveX,
      moveY: this.moveY,
      aimX: this.aimX,
      aimY: this.aimY,
      sprint: this.sprint,
      pass: this.pressed.has('pass'),
      passHeld: this.held.has('pass'),
      loftedPass: this.pressed.has('lofted'),
      loftedPassHeld: this.held.has('lofted'),
      shoot: this.pressed.has('shoot'),
      shootHeld: this.held.has('shoot'),
      tackle: this.pressed.has('tackle'),
      switchPlayer: this.pressed.has('switch'),
    };
    this.pressed.clear();
    if (this.clearAimAfterRead) {
      this.aimX = undefined;
      this.aimY = undefined;
      this.clearAimAfterRead = false;
    }
    return commands;
  }

  private primaryAction(): LogicalAction {
    if (this.context.hasBall || this.context.canHeadBall) {
      return 'shoot';
    }
    return 'tackle';
  }

  private secondaryAction(): LogicalAction {
    if (this.context.hasBall || this.context.canHeadBall) {
      return 'pass';
    }
    return 'switch';
  }

  private tertiaryAction(): LogicalAction | undefined {
    if (this.context.hasBall) {
      return 'lofted';
    }
    if (this.context.canBicycleKick) {
      return 'tackle';
    }
    return undefined;
  }

  private refreshLabels(): void {
    const ctx = this.context;
    if (ctx.hasBall) {
      this.primaryBtn.textContent = touchTexts.shoot;
      this.secondaryBtn.textContent = touchTexts.pass;
      this.tertiaryBtn.textContent = touchTexts.loft;
      this.tertiaryBtn.classList.remove('touch-btn--hidden');
    } else if (ctx.canHeadBall || ctx.canBicycleKick) {
      this.primaryBtn.textContent = touchTexts.header;
      this.secondaryBtn.textContent = touchTexts.headPass;
      this.tertiaryBtn.textContent = touchTexts.bicycle;
      this.tertiaryBtn.classList.toggle('touch-btn--hidden', !ctx.canBicycleKick);
    } else {
      this.primaryBtn.textContent = ctx.isKeeper ? touchTexts.dive : touchTexts.tackle;
      this.secondaryBtn.textContent = touchTexts.switchPlayer;
      this.tertiaryBtn.classList.add('touch-btn--hidden');
    }
  }

  private makeButton(
    className: string,
    pickAction: () => LogicalAction | undefined,
  ): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;

    button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      const action = pickAction();
      if (!action) {
        return;
      }
      button.setPointerCapture(event.pointerId);
      button.classList.add('touch-btn--active');
      this.activeButtons.set(event.pointerId, {
        pointerId: event.pointerId,
        action,
        startX: event.clientX,
        startY: event.clientY,
        element: button,
        aim: undefined,
      });
      this.pressed.add(action);
      this.held.add(action);
      this.clearAimAfterRead = false;
    });

    button.addEventListener('pointermove', (event) => {
      const active = this.activeButtons.get(event.pointerId);
      if (!active) {
        return;
      }
      if (active.action === 'pass' || active.action === 'lofted' || active.action === 'shoot') {
        const drag = touchAimDrag(
          event.clientX - active.startX,
          event.clientY - active.startY,
          AIM_DRAG_RADIUS,
        );
        active.aim = drag;
        this.syncAim();
      }
    });

    const release = (event: PointerEvent): void => {
      const active = this.activeButtons.get(event.pointerId);
      if (!active) {
        return;
      }
      this.activeButtons.delete(event.pointerId);
      button.classList.remove('touch-btn--active');
      this.rebuildHeld();
      if (active.aim) {
        this.aimX = active.aim.x;
        this.aimY = active.aim.y;
        this.clearAimAfterRead = true;
      } else {
        this.syncAim();
      }
    };
    button.addEventListener('pointerup', release);
    button.addEventListener('pointercancel', release);

    return button;
  }

  private bindStick(zone: HTMLElement): void {
    zone.addEventListener('pointerdown', (event) => {
      if (this.stickPointer !== undefined) {
        return;
      }
      event.preventDefault();
      zone.setPointerCapture(event.pointerId);
      this.stickPointer = event.pointerId;
      const margin = STICK_RADIUS + 14;
      this.stickOriginX = Math.max(margin, Math.min(window.innerWidth * 0.45, event.clientX));
      this.stickOriginY = Math.max(
        margin + 48,
        Math.min(window.innerHeight - margin, event.clientY),
      );
      this.stick.style.left = `${this.stickOriginX}px`;
      this.stick.style.top = `${this.stickOriginY}px`;
      this.stick.classList.add('touch-stick--active');
      this.updateStick(event.clientX, event.clientY);
    });

    zone.addEventListener('pointermove', (event) => {
      if (event.pointerId !== this.stickPointer) {
        return;
      }
      event.preventDefault();
      this.updateStick(event.clientX, event.clientY);
    });

    const release = (event: PointerEvent): void => {
      if (event.pointerId !== this.stickPointer) {
        return;
      }
      this.releaseStick();
    };
    zone.addEventListener('pointerup', release);
    zone.addEventListener('pointercancel', release);
  }

  private updateStick(clientX: number, clientY: number): void {
    const out = virtualStick(clientX - this.stickOriginX, clientY - this.stickOriginY, STICK_RADIUS);
    this.moveX = out.x;
    this.moveY = out.y;
    this.sprint = out.sprinting;
    this.knob.style.transform = `translate(${out.knobX}px, ${out.knobY}px)`;
    this.stick.classList.toggle('touch-stick--sprint', out.sprinting);
  }

  private releaseStick(): void {
    this.stickPointer = undefined;
    this.moveX = 0;
    this.moveY = 0;
    this.sprint = false;
    this.knob.style.transform = 'translate(0px, 0px)';
    this.stick.classList.remove('touch-stick--active', 'touch-stick--sprint');
    this.placeRestingStick();
  }

  private placeRestingStick(): void {
    this.stickOriginX = 96;
    this.stickOriginY = Math.max(120, window.innerHeight - 96);
    this.stick.style.left = `${this.stickOriginX}px`;
    this.stick.style.top = `${this.stickOriginY}px`;
  }

  private rebuildHeld(): void {
    this.held.clear();
    for (const active of this.activeButtons.values()) {
      this.held.add(active.action);
    }
  }

  private syncAim(): void {
    for (const active of this.activeButtons.values()) {
      if (active.aim) {
        this.aimX = active.aim.x;
        this.aimY = active.aim.y;
        this.clearAimAfterRead = false;
        return;
      }
    }
    this.aimX = undefined;
    this.aimY = undefined;
    this.clearAimAfterRead = false;
  }

  private resetAll(): void {
    this.releaseStick();
    for (const active of this.activeButtons.values()) {
      active.element.classList.remove('touch-btn--active');
    }
    this.activeButtons.clear();
    this.pressed.clear();
    this.held.clear();
    this.aimX = undefined;
    this.aimY = undefined;
    this.clearAimAfterRead = false;
  }
}
