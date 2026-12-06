import * as React from 'react';
import { Pressable, View } from 'react-native';
import { Controller, type Control, type FieldPath, type FieldValues } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Label } from '@/app.Commons/components/controls/label';
import { Text } from '@/app.Commons/components/controls/text';
import { getUserOnMapIcon } from '@/app.Commons/components/map/user-on-map-icon';
import { cn } from '@/uiColorScheme/utils';
import {
  USER_ON_MAP_ICON_LABELS,
  UserOnMapIcon,
} from '@/client-side.Commons/dataLayer/model/map/user-on-map-icons';

const ORDER = Object.values(UserOnMapIcon).filter((v): v is UserOnMapIcon => typeof v === 'number');

type MapIconPickerProps<TFieldValues extends FieldValues> = {
  control: Control<TFieldValues>;
  name: FieldPath<TFieldValues>;
  label: string;
  labelClassName?: string;
  editable?: boolean;
};

export function MapIconPicker<TFieldValues extends FieldValues>({
  control,
  name,
  label,
  labelClassName,
  editable = true,
}: MapIconPickerProps<TFieldValues>) {
  const { t } = useTranslation();
  return (
    <View className="gap-1.5">
      <Label nativeID={name} className={labelClassName}>{label}</Label>
      <Controller
        control={control}
        name={name}
        render={({ field: { onChange, value } }) => (
          <View className="flex-row flex-wrap gap-2">
            {ORDER.map((key) => {
              const Icon = getUserOnMapIcon(key);
              const selected = (value ?? UserOnMapIcon.Default) === key;
              return (
                <Pressable
                  key={key}
                  disabled={!editable}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => onChange(key)}
                  style={{ width: '31%' }}
                  className={cn(
                    'items-center gap-1.5 rounded-md border px-2 py-3',
                    selected ? 'border-primary bg-primary/10' : 'border-input bg-background',
                    !editable && 'opacity-50'
                  )}
                >
                  <View
                    className={cn(
                      'h-10 w-10 items-center justify-center rounded-full',
                      selected ? 'bg-primary' : 'bg-slate-900'
                    )}
                  >
                    <Icon className="text-white" size={20} />
                  </View>
                  <Text className={cn('text-xs', selected && 'font-semibold text-primary')}>
                    {t(USER_ON_MAP_ICON_LABELS[key])}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}
      />
    </View>
  );
}
