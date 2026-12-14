import { QueryClientProvider } from '@tanstack/react-query'
import { useState } from 'react'
import { FeedbackProvider } from '@/components/common/FeedbackProvider'
import { OutboxSyncBridge } from '@/hooks/OutboxSyncBridge'
import AppRouter from '@/router'
import { createQueryClient } from '@/store'

export default function App() {
  const [queryClient] = useState(createQueryClient)
  return (
    <QueryClientProvider client={queryClient}>
      <FeedbackProvider>
        <OutboxSyncBridge />
        <AppRouter />
      </FeedbackProvider>
    </QueryClientProvider>
  )
}
