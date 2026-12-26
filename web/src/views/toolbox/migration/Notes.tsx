import { Flex, Typography } from 'antd'

interface NotesProps {
  errors: string[]
  warnings: string[]
  empty?: string
}

export default function Notes({ errors, warnings, empty }: NotesProps) {
  if (errors.length + warnings.length === 0) return empty
  return (
    <Flex vertical>
      {errors.map((text, index) => (
        <Typography.Text key={index} type="danger" className="text-xs">
          {text}
        </Typography.Text>
      ))}
      {warnings.map((text, index) => (
        <Typography.Text key={index} type="warning" className="text-xs">
          {text}
        </Typography.Text>
      ))}
    </Flex>
  )
}
