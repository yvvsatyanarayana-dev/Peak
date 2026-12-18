import { Alert, type AlertButton, type AlertOptions } from 'react-native';

export interface PeakDialogRequest {
  id: number;
  title: string;
  message?: string;
  buttons: AlertButton[];
  cancelable: boolean;
  onDismiss?: () => void;
}

type DialogListener = (req: PeakDialogRequest) => void;

let nextId = 1;
let listener: DialogListener | null = null;
const pendingQueue: PeakDialogRequest[] = [];
let installed = false;
const originalAlert = Alert.alert.bind(Alert);

export function registerPeakDialogListener(fn: DialogListener | null): void {
  listener = fn;
  if (fn && pendingQueue.length > 0) {
    const items = pendingQueue.splice(0, pendingQueue.length);
    for (const item of items) fn(item);
  }
}

export function showPeakAlert(
  title: string,
  message?: string,
  buttons?: AlertButton[],
  options?: AlertOptions
): void {
  const normalizedButtons: AlertButton[] =
    buttons && buttons.length > 0 ? buttons : [{ text: 'OK', style: 'default' }];
  const req: PeakDialogRequest = {
    id: nextId++,
    title,
    message,
    buttons: normalizedButtons,
    cancelable: options?.cancelable !== false,
    onDismiss: options?.onDismiss,
  };
  if (listener) {
    listener(req);
  } else {
    pendingQueue.push(req);
    // Fallback to native alert if host never mounts
    if (pendingQueue.length > 10) {
      originalAlert(title, message, buttons, options);
    }
  }
}

export function installThemedAlertOverride(): void {
  if (installed) return;
  installed = true;
  Alert.alert = showPeakAlert;
}
