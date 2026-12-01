import * as React from 'react';
import { Modal, Platform, Pressable, View } from 'react-native';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { Controller, type Control, type FieldPath, type FieldValues } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { CalendarDays, Clock, X } from '@/components/ui/icons';
import { Label } from '@/app.Commons/components/controls/label';
import { Text } from '@/app.Commons/components/controls/text';
import DateTimeUtils from '@/client-side.Commons/helpers/DateTimeUtils';

type DateTimeFieldProps<TFieldValues extends FieldValues> = {
  control: Control<TFieldValues>;
  /** Holds the value as unix time (seconds), or null when empty. */
  name: FieldPath<TFieldValues>;
  label: string;
  labelClassName?: string;
  editable?: boolean;
  /** Also lets the user pick the time of day. False by default: date only. */
  timePicker?: boolean;
  /** Show/pick the time in 24-hour format. False by default. */
  use24Hour?: boolean;
};

type PickerMode = 'date' | 'time';

export function DateTimeField<TFieldValues extends FieldValues>({
  control,
  name,
  label,
  labelClassName,
  editable = true,
  timePicker = false,
  use24Hour = false,
}: DateTimeFieldProps<TFieldValues>) {
  const { t } = useTranslation();
  const [mode, setMode] = React.useState<PickerMode | null>(null);

  return (
    <View className="gap-1.5">
      <Label nativeID={name} className={labelClassName}>{label}</Label>
      <Controller
        control={control}
        name={name}
        render={({ field }) => {
          const value = field.value as number | null | undefined;
          const current = value ? DateTimeUtils.RestoreDateFromUnixTime(value) : new Date();

          const open = (m: PickerMode) => {
            if (!editable) return;
            if (!value) field.onChange(DateTimeUtils.CurUnixTime());
            setMode(m);
          };

          const onPicked = (event: DateTimePickerEvent, picked?: Date) => {
            // Android shows a dialog: it is closed by either outcome. iOS keeps its spinner open until "Done".
            if (Platform.OS === 'android') setMode(null);
            if (event.type !== 'set' || !picked) return;
            const next = new Date(current);
            if (mode === 'time') next.setHours(picked.getHours(), picked.getMinutes(), 0, 0);
            else next.setFullYear(picked.getFullYear(), picked.getMonth(), picked.getDate());
            field.onChange(DateTimeUtils.DateToUnixTime(next));
          };

          const picker = mode ? (
            <DateTimePicker
              value={current}
              mode={mode}
              is24Hour={use24Hour}
              display={Platform.OS === 'ios' ? 'spinner' : 'default'}
              onChange={onPicked}
            />
          ) : null;

          return (
            <>
              <View className="flex-row items-center gap-2">
                <Pressable
                  disabled={!editable}
                  onPress={() => open('date')}
                  className="native:h-12 h-10 flex-1 flex-row items-center gap-2 rounded-md border border-input bg-background px-3"
                >
                  <CalendarDays className="text-muted-foreground" size={16} />
                  <Text className={value ? '' : 'text-muted-foreground'}>
                    {value ? DateTimeUtils.GetFormattedUnixDate(value) : t('Select date')}
                  </Text>
                </Pressable>
                {timePicker && (
                  <Pressable
                    disabled={!editable}
                    onPress={() => open('time')}
                    className="native:h-12 h-10 flex-1 flex-row items-center gap-2 rounded-md border border-input bg-background px-3"
                  >
                    <Clock className="text-muted-foreground" size={16} />
                    <Text className={value ? '' : 'text-muted-foreground'}>
                      {value
                        ? use24Hour
                          ? DateTimeUtils.GetFormattedUnixTime24(value)
                          : DateTimeUtils.GetFormattedUnixTime(value)
                        : t('Select time')}
                    </Text>
                  </Pressable>
                )}
                {editable && !!value && (
                  <Pressable onPress={() => field.onChange(null)} hitSlop={8} accessibilityLabel={t('Clear')}>
                    <X className="text-muted-foreground" size={18} />
                  </Pressable>
                )}
              </View>
              {Platform.OS === 'ios' ? (
                <Modal visible={mode !== null} transparent animationType="slide" onRequestClose={() => setMode(null)}>
                  <View className="flex-1 justify-end bg-black/40">
                    <View className="bg-background p-4">
                      <Pressable onPress={() => setMode(null)} className="items-end pb-2">
                        <Text className="font-semibold">{t('Done')}</Text>
                      </Pressable>
                      {picker}
                    </View>
                  </View>
                </Modal>
              ) : (
                picker
              )}
            </>
          );
        }}
      />
    </View>
  );
}
