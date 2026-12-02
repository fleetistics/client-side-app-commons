import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

/**
 * Extra bottom padding for a ScrollView's content while the keyboard is open, so the last fields
 * and buttons can be scrolled well above the keyboard. 0 when the keyboard is hidden.
 */
export function useKeyboardScrollPadding(extra = 120): number {
  const [padding, setPadding] = useState(0);
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, (e) => setPadding(e.endCoordinates.height + extra));
    const hide = Keyboard.addListener(hideEvent, () => setPadding(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, [extra]);
  return padding;
}
