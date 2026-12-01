import * as React from 'react';
import { FlatList, Modal, Pressable, View } from 'react-native';
import { Controller, type Control, type FieldPath, type FieldValues } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { ChevronDown } from '@/components/ui/icons';
import { Label } from '@/app.Commons/components/controls/label';
import { Text } from '@/app.Commons/components/controls/text';
import { cn } from '@/uiColorScheme/utils';

type SelectFieldProps<TFieldValues extends FieldValues> = {
  control: Control<TFieldValues>;
  /** Holds the selected option string, or null when nothing is selected. */
  name: FieldPath<TFieldValues>;
  label: string;
  labelClassName?: string;
  /** Static list; the selected string is stored in the field as is. */
  options: readonly string[];
  editable?: boolean;
};

export function SelectField<TFieldValues extends FieldValues>({
  control,
  name,
  label,
  labelClassName,
  options,
  editable = true,
}: SelectFieldProps<TFieldValues>) {
  const { t } = useTranslation();
  const [open, setOpen] = React.useState(false);
  const fieldRef = React.useRef<React.ComponentRef<typeof Pressable>>(null);
  // Window position of the field; the list is drawn right below it, with the same width.
  const [anchor, setAnchor] = React.useState<{ x: number; y: number; width: number; height: number } | null>(null);

  const openList = () => {
    fieldRef.current?.measureInWindow((x, y, width, height) => {
      setAnchor({ x, y, width, height });
      setOpen(true);
    });
  };

  return (
    <View className="gap-1.5">
      <Label nativeID={name} className={labelClassName}>{label}</Label>
      <Controller
        control={control}
        name={name}
        render={({ field }) => {
          const value = (field.value as string | null | undefined) ?? null;
          return (
            <>
              <Pressable
                ref={fieldRef}
                disabled={!editable}
                onPress={openList}
                className={`native:h-12 h-10 flex-row items-center justify-between rounded-md border border-input bg-background px-3 ${editable ? '' : 'opacity-50'}`}
              >
                <Text className={value ? '' : 'text-muted-foreground'}>{value ?? t('Select')}</Text>
                <ChevronDown className="text-muted-foreground" size={16} />
              </Pressable>
              <Modal visible={open} transparent animationType="none" statusBarTranslucent onRequestClose={() => setOpen(false)}>
                <Pressable className="flex-1" onPress={() => setOpen(false)}>
                  {anchor && (
                    <View
                      className="absolute overflow-hidden rounded-md border border-input bg-background shadow-lg"
                      style={{ left: anchor.x, top: anchor.y + anchor.height + 4, width: anchor.width, maxHeight: 280 }}
                    >
                      <FlatList
                        data={[null, ...options]}
                        keyExtractor={(o) => o ?? '__none'}
                        renderItem={({ item }) => (
                          <Pressable
                            className={cn('px-3 py-3', item === null && 'border-b border-input', item !== null && item === value && 'bg-primary')}
                            onPress={() => {
                              field.onChange(item);
                              setOpen(false);
                            }}
                          >
                            <Text className={item !== null && item === value ? 'font-semibold text-primary-foreground' : item === null ? 'text-muted-foreground' : ''}>
                              {item ?? t('Select')}
                            </Text>
                          </Pressable>
                        )}
                      />
                    </View>
                  )}
                </Pressable>
              </Modal>
            </>
          );
        }}
      />
    </View>
  );
}
