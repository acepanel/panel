import type { PageRoute, RouteModule } from '@/types/router'

const views = import.meta.glob<Awaited<ReturnType<PageRoute['component']>>>('./*/IndexView.tsx')

const titles = {
  apache: 'Apache',
  caddy: 'Caddy',
  clickhouse: 'ClickHouse',
  codeserver: 'Code Server',
  docker: 'Docker',
  elasticsearch: 'ElasticSearch',
  fail2ban: 'Fail2ban Manager',
  frp: 'Frp Manager',
  gitea: 'Gitea',
  grafana: 'Grafana',
  kafka: 'Kafka',
  mariadb: 'MariaDB',
  memcached: 'Memcached',
  minio: 'MinIO',
  mongodb: 'MongoDB',
  mysql: 'MySQL',
  nginx: 'Nginx',
  openlitespeed: 'OpenLiteSpeed',
  openresty: 'OpenResty',
  opensearch: 'OpenSearch',
  percona: 'Percona',
  pgadmin: 'pgAdmin',
  phpmyadmin: 'phpMyAdmin',
  podman: 'Podman',
  postgresql: 'PostgreSQL',
  prometheus: 'Prometheus',
  pureftpd: 'Pure-FTPd',
  redis: 'Redis',
  rocketmq: 'RocketMQ',
  rsync: 'Rsync Manager',
  s3fs: 'S3fs Manager',
  stalwart: 'Stalwart',
  supervisor: 'Supervisor Manager',
  valkey: 'Valkey',
}

export default {
  name: 'apps',
  pages: Object.entries(titles).map(([slug, title]) => ({
    path: `/apps/${slug}`,
    title,
    component: views[`./${slug}/IndexView.tsx`]!,
  })),
} satisfies RouteModule
