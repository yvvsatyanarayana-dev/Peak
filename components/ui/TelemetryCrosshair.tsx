import React from 'react';
import { ViewStyle } from 'react-native';

interface MicroRulerProps {
  ticks?: number;
  inverted?: boolean;
  style?: ViewStyle;
}

interface GridCrosshairProps {
  top?: number;
  left?: number;
  right?: number;
  bottom?: number;
  inverted?: boolean;
  size?: number;
}

/** Intentionally minimal no-op primitives to keep Bento cards clean and distraction-free. */
export const MicroRuler: React.FC<MicroRulerProps> = () => null;
export const GridCrosshair: React.FC<GridCrosshairProps> = () => null;
