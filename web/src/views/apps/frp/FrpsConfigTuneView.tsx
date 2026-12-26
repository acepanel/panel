import frp from '@/api/apps/frp'
import ConfigTuneForm from '@/components/common/ConfigTuneForm'
import { $gettext } from '@/utils/gettext'
import type { TuneGroup } from '@/utils/tune'

import { getAuthGroup, getBoolOptions, getLogGroup, getWebServerFields } from './tuneGroups'

export default function FrpsConfigTuneView() {
  const boolOptions = getBoolOptions()

  const groups: TuneGroup[] = [
    {
      name: 'general',
      tab: $gettext('General'),
      tip: $gettext('Leave a field empty to comment out the option and use the frps default.'),
      fields: [
        {
          key: 'bind_addr',
          label: $gettext('Bind Address (bindAddr)'),
          type: 'text',
          placeholder: '0.0.0.0',
        },
        {
          key: 'bind_port',
          label: $gettext('Bind Port (bindPort)'),
          type: 'text',
          placeholder: '7000',
        },
        {
          key: 'kcp_bind_port',
          label: $gettext('KCP Bind Port (kcpBindPort)'),
          type: 'text',
          placeholder: $gettext('Leave empty to disable KCP'),
        },
        {
          key: 'quic_bind_port',
          label: $gettext('QUIC Bind Port (quicBindPort)'),
          type: 'text',
          placeholder: $gettext('Leave empty to disable QUIC'),
        },
        {
          key: 'proxy_bind_addr',
          label: $gettext('Proxy Bind Address (proxyBindAddr)'),
          type: 'text',
          placeholder: $gettext('Defaults to bindAddr'),
        },
        {
          key: 'sub_domain_host',
          label: $gettext('Subdomain Host (subDomainHost)'),
          type: 'text',
          placeholder: 'frps.com',
        },
        {
          key: 'max_ports_per_client',
          label: $gettext('Max Ports Per Client (maxPortsPerClient)'),
          type: 'text',
          placeholder: $gettext('0 means no limit'),
        },
        {
          key: 'udp_packet_size',
          label: $gettext('UDP Packet Size (udpPacketSize)'),
          type: 'text',
          placeholder: '1500',
        },
        {
          key: 'detailed_errors_to_client',
          label: $gettext('Detailed Errors To Client (detailedErrorsToClient)'),
          type: 'select',
          options: boolOptions,
        },
      ],
    },
    getAuthGroup(),
    {
      name: 'vhost',
      tab: $gettext('HTTP(S)'),
      tip: $gettext('Required for http and https type proxies.'),
      fields: [
        {
          key: 'vhost_http_port',
          label: $gettext('HTTP Port (vhostHTTPPort)'),
          type: 'text',
          placeholder: '80',
        },
        {
          key: 'vhost_https_port',
          label: $gettext('HTTPS Port (vhostHTTPSPort)'),
          type: 'text',
          placeholder: '443',
        },
        {
          key: 'vhost_http_timeout',
          label: $gettext('HTTP Response Timeout (vhostHTTPTimeout)'),
          type: 'text',
          placeholder: '60',
        },
        {
          key: 'tcpmux_http_connect_port',
          label: $gettext('TCPMux HTTP Connect Port (tcpmuxHTTPConnectPort)'),
          type: 'text',
          placeholder: $gettext('Required for tcpmux type proxies'),
        },
        {
          key: 'custom_404_page',
          label: $gettext('Custom 404 Page (custom404Page)'),
          type: 'text',
          placeholder: '/path/to/404.html',
        },
      ],
    },
    {
      name: 'dashboard',
      tab: $gettext('Dashboard'),
      tip: $gettext('The frps dashboard is available only when the port is set.'),
      fields: [
        ...getWebServerFields('7500'),
        {
          key: 'enable_prometheus',
          label: $gettext('Enable Prometheus (enablePrometheus)'),
          type: 'select',
          options: boolOptions,
        },
      ],
    },
    {
      name: 'transport',
      tab: $gettext('Transport'),
      tip: $gettext('Do not modify these options unless you know what they do.'),
      tipType: 'warning',
      fields: [
        {
          key: 'transport_max_pool_count',
          label: $gettext('Max Pool Count (transport.maxPoolCount)'),
          type: 'text',
          placeholder: '5',
        },
        {
          key: 'transport_tcp_mux',
          label: $gettext('TCP Mux (transport.tcpMux)'),
          type: 'select',
          options: boolOptions,
        },
        {
          key: 'transport_tcp_mux_keepalive_interval',
          label: $gettext('TCP Mux Keepalive Interval (transport.tcpMuxKeepaliveInterval)'),
          type: 'text',
          placeholder: '30',
        },
        {
          key: 'transport_tcp_keepalive',
          label: $gettext('TCP Keepalive (transport.tcpKeepalive)'),
          type: 'text',
          placeholder: '7200',
        },
        {
          key: 'transport_heartbeat_timeout',
          label: $gettext('Heartbeat Timeout (transport.heartbeatTimeout)'),
          type: 'text',
          placeholder: '90',
        },
        {
          key: 'transport_tls_force',
          label: $gettext('Force TLS (transport.tls.force)'),
          type: 'select',
          options: boolOptions,
        },
        {
          key: 'transport_tls_cert_file',
          label: $gettext('TLS Certificate (transport.tls.certFile)'),
          type: 'text',
          placeholder: 'server.crt',
        },
        {
          key: 'transport_tls_key_file',
          label: $gettext('TLS Private Key (transport.tls.keyFile)'),
          type: 'text',
          placeholder: 'server.key',
        },
        {
          key: 'transport_tls_trusted_ca_file',
          label: $gettext('TLS CA (transport.tls.trustedCaFile)'),
          type: 'text',
          placeholder: 'ca.crt',
        },
      ],
    },
    getLogGroup('frps'),
  ]

  return (
    <ConfigTuneForm
      queryKey={['frp', 'server']}
      fetch={frp.server}
      save={frp.saveServer}
      groups={groups}
      restart
    />
  )
}
