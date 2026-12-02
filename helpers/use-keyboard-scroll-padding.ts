import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

const BASE_PADDING = 48;

/**
 * Extra bottom padding for a ScrollView's content while the keyboard is open, so the last fields
 * and buttons can be scrolled well above the keyboard. A base padding (48) when the keyboard is hidden.
 */
export function useKeyboardScrollPadding(extra = 240): number {
  const [padding, setPadding] = useState(BASE_PADDING);
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, (e) => setPadding(e.endCoordinates.height + extra));
    const hide = Keyboard.addListener(hideEvent, () => setPadding(BASE_PADDING));
    return () => {
      show.remove();
      hide.remove();
    };
  }, [extra]);
  return padding;
}
