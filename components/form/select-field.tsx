import * as React from 'react';
import { FlatList, Modal, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Controller, type Control, type FieldPath, type FieldValues } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { ChevronDown } from '@/components/ui/icons';
import { Label } from '@/app.Commons/components/controls/label';
import { Text } from '@/app.Commons/components/controls/text';

type SelectFieldProps<TFieldValues extends FieldValues> = {
  control: Control<TFieldValues>;
  /** Holds the selected option string, or null when nothing is selected. */
  name: FieldPath<TFieldValues>;
  label: string;
  /** Static list; the selected string is stored in the field as is. */
  options: readonly string[];
  editable?: boolean;
};

export function SelectField<TFieldValues extends FieldValues>({
  control,
  name,
  label,
  options,
  editable = true,
}: SelectFieldProps<TFieldValues>) {
  const { t } = useTranslation();
  const [open, setOpen] = React.useState(false);

  return (
    <View className="gap-1.5">
      <Label nativeID={name}>{label}</Label>
      <Controller
        control={control}
        name={name}
        render={({ field }) => {
          const value = (field.value as string | null | undefined) ?? null;
          return (
            <>
              <Pressable
                disabled={!editable}
                onPress={() => setOpen(true)}
                className={`native:h-12 h-10 flex-row items-center justify-between rounded-md border border-input bg-background px-3 ${editable ? '' : 'opacity-50'}`}
              >
                <Text className={value ? '' : 'text-muted-foreground'}>{value ?? t('Select')}</Text>
                <ChevronDown className="text-muted-foreground" size={16} />
              </Pressable>
              <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
                <Pressable className="flex-1 justify-center bg-black/40 p-6" onPress={() => setOpen(false)}>
                  <SafeAreaView>
                    <View className="rounded-md bg-background">
                      <FlatList
                        data={[null, ...options]}
                        keyExtractor={(o) => o ?? '__none'}
                        renderItem={({ item }) => (
                          <Pressable
                            className="px-4 py-3"
                            onPress={() => {
                              field.onChange(item);
                              setOpen(false);
                            }}
                          >
                            <Text className={item === value ? 'font-semibold' : item === null ? 'text-muted-foreground' : ''}>
                              {item ?? t('Select')}
                            </Text>
                          </Pressable>
                        )}
                      />
                    </View>
                  </SafeAreaView>
                </Pressable>
              </Modal>
            </>
          );
        }}
      />
    </View>
  );
}
