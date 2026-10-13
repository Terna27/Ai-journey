import {File,Paths} from 'expo-file-system';
import type {ImagePickerAsset} from 'expo-image-picker';
export function preparePodcastArtworkUpload(asset:ImagePickerAsset){
 if(!asset.uri)throw Error('The selected image is unavailable. Choose the artwork again.');
 const inferred=/\.png(?:\?|$)/i.test(asset.uri)?'image/png':/\.webp(?:\?|$)/i.test(asset.uri)?'image/webp':'image/jpeg';
 const type=(asset.mimeType??inferred).toLowerCase().replace('image/jpg','image/jpeg');
 const extension=type==='image/png'?'png':type==='image/webp'?'webp':type==='image/jpeg'?'jpg':null;
 if(!extension)throw Error('Choose a JPEG, PNG or WebP image for podcast artwork.');
 const source=new File(asset.uri);if(!source.exists)throw Error('The selected image can no longer be read. Choose the artwork again.');
 const size=source.size??asset.fileSize??0;if(size>10*1024*1024)throw Error('Podcast artwork must be 10 MB or smaller. Choose a smaller image.');if(size<=0)throw Error('The selected image is empty or unreadable. Choose it again.');
 const file=new File(Paths.cache,`podcast-artwork-${Date.now()}-${Math.random().toString(16).slice(2)}.${extension}`);source.copy(file);
 const form=new FormData();form.append('artwork',{uri:file.uri,name:file.name,type} as unknown as Blob);
 return {form,uri:file.uri,type,cleanup:()=>{try{if(file.exists)file.delete()}catch{/* Cache cleanup is best effort. */}}};
}
