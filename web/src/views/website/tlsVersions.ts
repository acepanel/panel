const labels: Record<string, string> = {
  TLSv1: 'TLS 1.0',
  'TLSv1.1': 'TLS 1.1',
  'TLSv1.2': 'TLS 1.2',
  'TLSv1.3': 'TLS 1.3',
}

export const tlsVersionOptions = (versions: string[]) =>
  versions.map((value) => ({ label: labels[value], value }))
