import {useRef} from 'react';
import {TextInput,type TextInputProps} from 'react-native';
export function KeyboardAwareInput({onFocusedInput,...props}:TextInputProps&{onFocusedInput:(input:TextInput)=>void}){const ref=useRef<TextInput>(null);return <TextInput {...props} ref={ref} onFocus={event=>{if(ref.current)onFocusedInput(ref.current);props.onFocus?.(event)}}/>}
