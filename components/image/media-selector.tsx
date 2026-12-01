import * as React from 'react';
import { Image, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Controller, type Control, type FieldPath, type FieldValues } from 'react-hook-form';
import { Camera, ImagePlus, Trash2, User, Video } from '@/components/ui/icons';
import { Button } from '@/app.Commons/components/controls/button';
import { Label } from '@/app.Commons/components/controls/label';
import { Text } from '@/app.Commons/components/controls/text';
import { FilterMediaHelper } from '@/app.Commons/components/image/filter-medias-helper';
import { OpenGallery, OpenPhoto, OpenVideo } from '@/app.Commons/components/image/media-selector-helper';
import { ViewUploadedMedias } from '@/app.Commons/components/image/viewUploadedMedias';
import type { EditorUploadedMedia } from '@/client-side.Commons/dataLayer/model/uploaded-media';
import { MediaUploadService } from '@/app.Commons/services/media-uploader/mediaUploadService';

export type MediaSelectorProps<TFieldValues extends FieldValues = FieldValues> = {
  control: Control<TFieldValues>;
  name: FieldPath<TFieldValues>;
  label?: string;
  labelClassName?: string;
  groupKey?: number;
  readOnly?: boolean;
  hideGallery?: boolean;
  hideVideo?: boolean;
  hidePhoto?: boolean;
  singleMode?: boolean;
  /** 'avatar': round avatar with the camera / gallery icon buttons next to it, on one row (single photo). */
  variant?: 'default' | 'avatar';
};

export function MediaSelector<TFieldValues extends FieldValues = FieldValues>({
  control,
  name,
  label,
  labelClassName,
  groupKey,
  readOnly,
  hideGallery,
  hideVideo,
  hidePhoto,
  singleMode,
  variant = 'default',
}: MediaSelectorProps<TFieldValues>) {
  const { t } = useTranslation();
  return (
    <Controller
      control={control}
      name={name}
      render={({ field: { onChange, value } }) => {
        const values = value as EditorUploadedMedia[] | undefined;
        const groupMedia = FilterMediaHelper.FilterMediaByGroup(values, groupKey);

        if (variant === 'avatar') {
          const first = groupMedia?.[0];
          const photoUri = first ? (first.PreviewUrl ?? first.Url) : undefined;
          const takePhoto = () => OpenPhoto(onChange, values ?? [], singleMode ?? false, groupKey);
          return (
            <View className="gap-1.5">
              {label && <Label nativeID={name} className={labelClassName}>{label}</Label>}
              <View className="flex-row items-center gap-3 py-1">
                {photoUri ? (
                  <View className="h-[60px] w-[60px] overflow-hidden rounded-full border-2 border-primary p-[2px]">
                    <Image source={{ uri: photoUri }} style={{ flex: 1, borderRadius: 999 }} />
                  </View>
                ) : (
                  <View className="h-[60px] w-[60px] items-center justify-center rounded-full border-2 border-dashed border-input bg-muted">
                    <User className="text-muted-foreground" size={30} />
                  </View>
                )}
                {!readOnly && (
                  <View className="flex-row gap-2">
                    {!hidePhoto && (
                      <Button variant="outline" size="icon" className="h-14 w-14" accessibilityLabel={t('Take photo')} onPress={takePhoto}>
                        <Camera className="text-foreground" size={24} />
                      </Button>
                    )}
                    {!hideGallery && (
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-14 w-14"
                        accessibilityLabel={t('From gallery')}
                        onPress={() => OpenGallery(onChange, values ?? [], singleMode ?? false, groupKey)}
                      >
                        <ImagePlus className="text-foreground" size={24} />
                      </Button>
                    )}
                    {photoUri && (
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-14 w-14"
                        accessibilityLabel={t('Remove photo')}
                        onPress={() => {
                          groupMedia?.forEach((item: EditorUploadedMedia) => MediaUploadService.Dequeue(item.Guid));
                          onChange(FilterMediaHelper.RemoveAllGroupMedia(values, groupKey));
                        }}
                      >
                        <Trash2 className="text-destructive" size={24} />
                      </Button>
                    )}
                  </View>
                )}
              </View>
            </View>
          );
        }

        return (
          <View className="gap-1.5">
            {label && <Label nativeID={name} className={labelClassName}>{label}</Label>}

            {groupMedia && (
              <ViewUploadedMedias
                files={groupMedia}
                removeItem={
                  readOnly
                    ? undefined
                    : (item: EditorUploadedMedia) => {
                        MediaUploadService.Dequeue(item.Guid);
                        onChange(FilterMediaHelper.RemoveSingleMedia(item, values));
                      }
                }
              />
            )}

            {!readOnly && (
              <View className="flex-row items-center gap-2">
                {groupMedia && (
                  <Button
                    variant="outline"
                    size="icon"
                    onPress={() => {
                      groupMedia?.forEach((item: EditorUploadedMedia) => MediaUploadService.Dequeue(item.Guid));
                      onChange(FilterMediaHelper.RemoveAllGroupMedia(values, groupKey));
                    }}
                  >
                    <Trash2 className="text-destructive" size={18} />
                  </Button>
                )}
                {!hidePhoto && (
                  <Button
                    variant="outline"
                    size="icon"
                    onPress={() => OpenPhoto(onChange, values ?? [], singleMode ?? false, groupKey)}
                  >
                    <Camera className="text-foreground" size={18} />
                  </Button>
                )}
                {!hideVideo && (
                  <Button
                    variant="outline"
                    size="icon"
                    onPress={() => OpenVideo(onChange, values ?? [], singleMode ?? false, groupKey)}
                  >
                    <Video className="text-foreground" size={18} />
                  </Button>
                )}
                {!hideGallery && (
                  <Button
                    variant="outline"
                    size="icon"
                    onPress={() => OpenGallery(onChange, values ?? [], singleMode ?? false, groupKey)}
                  >
                    <ImagePlus className="text-foreground" size={18} />
                  </Button>
                )}
              </View>
            )}
          </View>
        );
      }}
    />
  );
}
