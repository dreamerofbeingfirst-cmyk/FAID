export default function Message({ role, content }) {
  const style = {
    user: 'ml-auto bg-aid text-white',
    assistant: 'bg-mist text-slate-900',
    error: 'border-2 border-alarm text-alarm',
  }[role]

  return (
    <div className={`w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-xl px-4 py-3 ${style}`}>
      {content}
    </div>
  )
}
