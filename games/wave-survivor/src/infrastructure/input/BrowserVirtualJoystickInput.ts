import type { JoystickRenderSnapshot } from "../../domain/GamePresentationPort.js";
import type { MovementInputPort } from "../../domain/MovementInputPort.js";
import {
  createMovementIntent,
  ZERO_MOVEMENT_INTENT,
  type MovementIntent,
} from "../../domain/movement/MovementIntent.js";
import type { FittedScreenLayout } from "../../renderer/AspectFit.js";
import { VIRTUAL_JOYSTICK_GEOMETRY } from "./VirtualJoystickConfig.js";

interface JoystickLayout {
  readonly cssScale: number;
  readonly width: number;
  readonly height: number;
  readonly centerX: number;
  readonly centerY: number;
  readonly baseRadius: number;
  readonly knobRadius: number;
}

interface PointerGesture {
  readonly pointerId: number;
  clientX: number;
  clientY: number;
  /** Raw displacement measured in joystick radii. */
  offsetX: number;
  offsetY: number;
}

export type VirtualJoystickPresentationSnapshot = JoystickRenderSnapshot;

/** Canvas-owned Pointer Events adapter for one fixed virtual joystick. */
export class BrowserVirtualJoystickInput implements MovementInputPort {
  private gesture: PointerGesture | null = null;
  private readonly didModifyTouchAction: boolean;
  private layout: JoystickLayout | null = null;
  private movementIntent: MovementIntent = ZERO_MOVEMENT_INTENT;
  private presentationSnapshot: JoystickRenderSnapshot | null = null;
  private readonly previousTouchAction: string;
  private surface: HTMLCanvasElement | null;

  constructor(surface: HTMLCanvasElement) {
    this.surface = surface;
    this.previousTouchAction = surface.style.touchAction;
    this.didModifyTouchAction = this.previousTouchAction !== "none";

    if (this.didModifyTouchAction) {
      surface.style.touchAction = "none";
    }

    surface.addEventListener("pointerdown", this.handlePointerDown);
    surface.addEventListener("pointermove", this.handlePointerMove);
    surface.addEventListener("pointerup", this.handlePointerUp);
    surface.addEventListener("pointercancel", this.handlePointerCancel);
    surface.addEventListener(
      "lostpointercapture",
      this.handleLostPointerCapture,
    );
  }

  /** Apply the same fitted screen dimensions used for drawing. */
  setScreenLayout(screen: FittedScreenLayout | null): void {
    if (!this.surface) return;

    if (!screen) {
      this.layout = null;
      this.endGesture(true);
      return;
    }

    const { fit, logicalSize } = screen;
    const { safeInsetCssPixels, baseRadiusCssPixels, knobRadiusCssPixels } =
      VIRTUAL_JOYSTICK_GEOMETRY;
    const cssCenterOffset = safeInsetCssPixels + baseRadiusCssPixels;
    const sizeFactor = Math.min(
      1,
      Math.min(fit.displayWidth, fit.displayHeight) / (cssCenterOffset * 2),
    );
    const logicalFactor = sizeFactor / fit.scale;
    const inset = cssCenterOffset * logicalFactor;
    this.layout = {
      cssScale: fit.scale,
      width: logicalSize.width,
      height: logicalSize.height,
      centerX: inset,
      centerY: logicalSize.height - inset,
      baseRadius: baseRadiusCssPixels * logicalFactor,
      knobRadius: knobRadiusCssPixels * logicalFactor,
    };
    this.refreshPresentationSnapshot();
  }

  readMovementIntent(): MovementIntent {
    return this.movementIntent;
  }

  readPresentationSnapshot(): VirtualJoystickPresentationSnapshot | null {
    return this.presentationSnapshot;
  }

  reset(): void {
    this.endGesture(true);
  }

  destroy(): void {
    const surface = this.surface;
    if (!surface) return;

    this.layout = null;
    this.endGesture(true);
    this.surface = null;
    surface.removeEventListener("pointerdown", this.handlePointerDown);
    surface.removeEventListener("pointermove", this.handlePointerMove);
    surface.removeEventListener("pointerup", this.handlePointerUp);
    surface.removeEventListener("pointercancel", this.handlePointerCancel);
    surface.removeEventListener(
      "lostpointercapture",
      this.handleLostPointerCapture,
    );

    if (this.didModifyTouchAction) {
      surface.style.touchAction = this.previousTouchAction;
    }
  }

  private readonly handlePointerDown = (event: PointerEvent): void => {
    const { surface, layout } = this;
    if (
      !surface ||
      !layout ||
      this.gesture ||
      !event.isPrimary ||
      event.button !== 0
    ) {
      return;
    }

    const { clientX, clientY } = event;
    const rect = surface.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      !(x >= 0 && x < rect.width && y >= 0 && y < rect.height)
    ) {
      return;
    }

    const offsetX =
      ((x / rect.width) * layout.width - layout.centerX) / layout.baseRadius;
    const offsetY =
      ((y / rect.height) * layout.height - layout.centerY) / layout.baseRadius;
    if (Math.hypot(offsetX, offsetY) > 1) return;

    try {
      surface.setPointerCapture(event.pointerId);
    } catch {
      return;
    }

    event.preventDefault();
    this.gesture = {
      pointerId: event.pointerId,
      clientX,
      clientY,
      offsetX,
      offsetY,
    };
    this.updateMovement(offsetX, offsetY);
  };

  private readonly handlePointerMove = (event: PointerEvent): void => {
    const { gesture, layout } = this;
    if (!gesture || !layout || event.pointerId !== gesture.pointerId) return;

    event.preventDefault();
    const { clientX, clientY } = event;
    if (clientX === gesture.clientX && clientY === gesture.clientY) return;

    // Keep an active drag relative to its last pointer position when the
    // fitted box moves or changes size underneath it.
    const cssRadius = layout.baseRadius * layout.cssScale;
    const offsetX = gesture.offsetX + (clientX - gesture.clientX) / cssRadius;
    const offsetY = gesture.offsetY + (clientY - gesture.clientY) / cssRadius;
    if (!Number.isFinite(Math.hypot(offsetX, offsetY))) {
      this.endGesture(true);
      return;
    }

    gesture.clientX = clientX;
    gesture.clientY = clientY;
    gesture.offsetX = offsetX;
    gesture.offsetY = offsetY;
    this.updateMovement(offsetX, offsetY);
  };

  private readonly handlePointerUp = (event: PointerEvent): void => {
    if (event.pointerId !== this.gesture?.pointerId) return;

    event.preventDefault();
    this.endGesture(true);
  };

  private readonly handlePointerCancel = this.handlePointerUp;

  private readonly handleLostPointerCapture = (event: PointerEvent): void => {
    if (event.pointerId !== this.gesture?.pointerId) return;

    this.endGesture(false);
  };

  private updateMovement(x: number, y: number): void {
    const distance = Math.hypot(x, y);
    const deadZone = VIRTUAL_JOYSTICK_GEOMETRY.deadZoneRatio;
    if (distance <= deadZone) {
      this.movementIntent = ZERO_MOVEMENT_INTENT;
    } else {
      const strength = Math.min(1, (distance - deadZone) / (1 - deadZone));
      this.movementIntent = createMovementIntent(
        (x / distance) * strength,
        (y / distance) * strength,
      );
    }
    this.refreshPresentationSnapshot();
  }

  private endGesture(releaseCapture: boolean): void {
    const pointerId = this.gesture?.pointerId;
    this.gesture = null;
    this.movementIntent = ZERO_MOVEMENT_INTENT;
    this.refreshPresentationSnapshot();

    if (
      releaseCapture &&
      pointerId !== undefined &&
      this.surface?.hasPointerCapture(pointerId)
    ) {
      try {
        this.surface.releasePointerCapture(pointerId);
      } catch {
        // The browser may already have released capture during interruption.
      }
    }
  }

  private refreshPresentationSnapshot(): void {
    const { layout, gesture } = this;
    if (!layout) {
      this.presentationSnapshot = null;
      return;
    }

    const offsetX = gesture?.offsetX ?? 0;
    const offsetY = gesture?.offsetY ?? 0;
    const divisor = Math.max(1, Math.hypot(offsetX, offsetY));
    const { centerX, centerY, baseRadius, knobRadius } = layout;
    this.presentationSnapshot = {
      active: gesture !== null,
      centerX,
      centerY,
      baseRadius,
      knobX: centerX + (offsetX / divisor) * baseRadius,
      knobY: centerY + (offsetY / divisor) * baseRadius,
      knobRadius,
    };
  }
}
