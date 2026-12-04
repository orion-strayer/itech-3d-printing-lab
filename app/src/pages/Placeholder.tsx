import { Badge, Stack, Text, Title } from '@mantine/core'

type Props = { title: string; phase: number; description: string }

/** Stand-in for sections that later phases build (see context/todo.md). */
export function Placeholder({ title, phase, description }: Props) {
  return (
    <Stack gap="xs" maw={640}>
      <Title order={2}>{title}</Title>
      <Text c="dimmed">{description}</Text>
      <Badge variant="light" w="fit-content">
        Coming in phase {phase}
      </Badge>
    </Stack>
  )
}
