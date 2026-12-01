import {
  calculateLogicalViewSize,
  type LogicalViewDefinition,
  type LogicalViewSize,
} from "../domain/arena/WorldView.js";

const MAX_DISPLAY_WIDTH_CSS_PIXELS = 1920;
const MAX_DISPLAY_HEIGHT_CSS_PIXELS = 1080;

/** Centered CSS display measurements for a logical view. */
export interface AspectFit {
  readonly scale: number;
  readonly displayWidth: number;
  readonly displayHeight: number;
  readonly horizontalOffset: number;
  readonly verticalOffset: number;
}

export interface FittedScreenLayout {
  readonly logicalSize: LogicalViewSize;
  readonly fit: AspectFit;
}

/**
 * Derive a logical view from the mount aspect and fit it uniformly in CSS.
 */
export function calculateAspectFit(
  availableWidth: number,
  availableHeight: number,
  definition: LogicalViewDefinition,
): FittedScreenLayout | null {
  const aspect = availableWidth / availableHeight;
  if (
    !Number.isFinite(aspect) ||
    aspect <= 0 ||
    availableWidth <= 0 ||
    availableHeight <= 0
  ) {
    return null;
  }

  const logicalSize = calculateLogicalViewSize(definition, aspect);
  const scale = Math.min(
    availableWidth / logicalSize.width,
    availableHeight / logicalSize.height,
    MAX_DISPLAY_WIDTH_CSS_PIXELS / logicalSize.width,
    MAX_DISPLAY_HEIGHT_CSS_PIXELS / logicalSize.height,
  );
  if (scale <= 0) return null;

  const displayWidth = logicalSize.width * scale;
  const displayHeight = logicalSize.height * scale;
  return {
    logicalSize,
    fit: {
      scale,
      displayWidth,
      displayHeight,
      horizontalOffset: Math.max(0, (availableWidth - displayWidth) / 2),
      verticalOffset: Math.max(0, (availableHeight - displayHeight) / 2),
    },
  };
}
