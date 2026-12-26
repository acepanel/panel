import type { RouteModule } from '@/types/router'

const runtimes = { go: 'Go', java: 'Java', nodejs: 'Node.js', python: 'Python', dotnet: '.NET' }

export default {
  name: 'environment',
  pages: [
    { path: '/environment/php/:slug', title: 'PHP', component: () => import('./PHPView') },
    ...Object.entries(runtimes).map(([runtime, title]) => ({
      path: `/environment/${runtime}/:slug`,
      title,
      component: () => import('./RuntimeView'),
      runtime,
    })),
  ],
} satisfies RouteModule
