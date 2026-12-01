import * as React from 'react';
import { View } from 'react-native';
import { Controller, type Control, type FieldPath, type FieldValues, type RegisterOptions } from 'react-hook-form';
import { Input } from '@/app.Commons/components/controls/input';
import { Label } from '@/app.Commons/components/controls/label';
import { Text } from '@/app.Commons/components/controls/text';
import { cn } from '@/uiColorScheme/utils';
import type { LucideIcon } from '@/components/ui/icons';

type ControlFieldProps<TFieldValues extends FieldValues> = {
  control: Control<TFieldValues>;
  name: FieldPath<TFieldValues>;
  label: string;
  labelClassName?: string;
  /** Optional icon shown inside the input, on the left. */
  icon?: LucideIcon;
  editable?: boolean;
  multiline?: boolean;
  rules?: Omit<RegisterOptions<TFieldValues, FieldPath<TFieldValues>>, 'valueAsNumber' | 'valueAsDate' | 'setValueAs' | 'disabled'>;
};

export function ControlField<TFieldValues extends FieldValues>({
  control,
  name,
  label,
  labelClassName,
  icon: Icon,
  editable = true,
  multiline = false,
  rules,
}: ControlFieldProps<TFieldValues>) {
  return (
    <View className="gap-1.5">
      <Label nativeID={name} className={labelClassName}>{label}</Label>
      <Controller
        control={control}
        name={name}
        rules={rules}
        render={({ field: { onChange, onBlur, value }, fieldState: { error } }) => (
          <>
            <View>
            <Input
              aria-labelledby={name}
              value={(value as string | null | undefined) ?? ''}
              onChangeText={onChange}
              onBlur={onBlur}
              editable={editable}
              multiline={multiline}
              textAlignVertical={multiline ? 'top' : undefined}
              className={cn(multiline && 'native:h-32 h-32 py-2', Icon && 'pl-10')}
            />
            {Icon ? <Icon className="absolute left-3 text-muted-foreground" pointerEvents="none" style={{ top: multiline ? 12 : 15 }} size={18} /> : null}
            </View>
            {error?.message ? <Text className="text-xs text-destructive">{error.message}</Text> : null}
          </>
        )}
      />
    </View>
  );
}
