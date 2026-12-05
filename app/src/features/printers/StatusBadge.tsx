import { Badge, type BadgeProps } from '@mantine/core'
import { statusMeta, type PrinterStatus } from './api'

export function StatusBadge({ status, ...props }: { status: PrinterStatus } & BadgeProps) {
  const meta = statusMeta[status]
  const Icon = meta.icon
  return (
    <Badge
      color={meta.color}
      variant="light"
      leftSection={<Icon size={14} stroke={1.8} />}
      style={{ flexShrink: 0 }}
      {...props}
    >
      {meta.label}
    </Badge>
  )
}
