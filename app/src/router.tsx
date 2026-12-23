import { Suspense, lazy } from 'react'
import { createBrowserRouter } from 'react-router'
import { AppLayout } from './components/AppLayout'
import { IssuePage } from './features/issues/IssuePage'
import { PrinterList } from './features/printers/PrinterList'
import { PrinterPage } from './features/printers/PrinterPage'
import { Home } from './pages/Home'
import { Inbox } from './pages/Inbox'
import { More } from './pages/More'
import { Placeholder } from './pages/Placeholder'
import { Privacy } from './pages/Privacy'
import { Search } from './pages/Search'
import { Users } from './pages/Users'

// Development only: dropped from the built app.
const DevTroubleshooter = import.meta.env.DEV ? lazy(() => import('./pages/DevTroubleshooter')) : null
const DevSaveLog = import.meta.env.DEV ? lazy(() => import('./pages/DevSaveLog')) : null

export const router = createBrowserRouter([
  {
    element: <AppLayout />,
    children: [
      { path: '/', element: <Home /> },
      { path: '/printers', element: <PrinterList /> },
      { path: '/printers/:id', element: <PrinterPage /> },
      { path: '/issues/:id', element: <IssuePage /> },
      { path: '/search', element: <Search /> },
      {
        path: '/book',
        element: (
          <Placeholder
            title="Book a printer"
            phase={3}
            description="Reserve a printer, with a warning when it has an open issue."
          />
        ),
      },
      {
        path: '/learn',
        element: (
          <Placeholder
            title="Learn"
            phase={5}
            description="How to slice a print, use the printers and fix common problems."
          />
        ),
      },
      { path: '/more', element: <More /> },
      { path: '/privacy', element: <Privacy /> },
      { path: '/users', element: <Users /> },
      { path: '/inbox', element: <Inbox /> },
      {
        path: '/announcements',
        element: <Placeholder title="Announcements" phase={4} description="News from the lab." />,
      },
      {
        path: '/faq',
        element: (
          <Placeholder title="FAQ & lab rules" phase={4} description="Common questions and the rules of the lab." />
        ),
      },
      {
        path: '/wishlist',
        element: (
          <Placeholder title="Order wishlist" phase={6} description="Suggest supplies or tools for the lab to buy." />
        ),
      },
      {
        path: '/inventory',
        element: (
          <Placeholder title="Inventory" phase={6} description="Filament, tools and spare parts in the lab." />
        ),
      },
      ...(DevTroubleshooter ? [{ path: '/dev/troubleshooter', element: <Suspense fallback={null}><DevTroubleshooter /></Suspense> }] : []),
      ...(DevSaveLog ? [{ path: '/dev/save-log', element: <Suspense fallback={null}><DevSaveLog /></Suspense> }] : []),
      {
        path: '*',
        element: <Placeholder title="Page not found" phase={0} description="This page doesn't exist." />,
      },
    ],
  },
])
