import { useRef, useState, type InputHTMLAttributes } from 'react'
import './CatalogImport.css'

export default function CatalogFileInput(props: InputHTMLAttributes<HTMLInputElement>) {
  const input = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')
  return <div className="catalog-drop" onDragOver={event => {
    event.preventDefault()
    event.dataTransfer.dropEffect = props.disabled ? 'none' : 'copy'
  }} onDrop={event => {
    event.preventDefault()
    event.stopPropagation()
    if (props.disabled || !input.current) return
    const files = event.dataTransfer.files
    if (!files.length) return
    if (!props.multiple && files.length !== 1) {
      setError('Drop one file at a time.')
      return
    }
    setError('')
    input.current.files = files
    input.current.dispatchEvent(new Event('change', { bubbles: true }))
  }}>
    <span>Drag and drop {props.multiple ? 'files' : 'a file'} here, or browse below.</span>
    <input {...props} ref={input} type="file" />
    {error && <span role="alert" className="error-text">{error}</span>}
  </div>
}
