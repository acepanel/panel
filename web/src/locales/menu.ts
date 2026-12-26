import { $gettext } from '@/utils/gettext'

// 动态标题须以字面量登记才能被 gettext 提取
export function translateTitle(key: string): string {
  const titles: { [key: string]: string } = {
    Apps: $gettext('Apps'),
    Backup: $gettext('Backup'),
    Certificate: $gettext('Certificate'),
    Container: $gettext('Container'),
    Database: $gettext('Database'),
    Files: $gettext('Files'),
    Home: $gettext('Home'),
    Security: $gettext('Security'),
    Login: $gettext('Login'),
    Logs: $gettext('Logs'),
    Monitoring: $gettext('Monitoring'),
    Project: $gettext('Project'),
    Setting: $gettext('Setting'),
    Terminal: $gettext('Terminal'),
    Task: $gettext('Task'),
    Toolbox: $gettext('Toolbox'),
    Update: $gettext('Update'),
    Website: $gettext('Website'),
    'Fail2ban Manager': $gettext('Fail2ban Manager'),
    'S3fs Manager': $gettext('S3fs Manager'),
    'Supervisor Manager': $gettext('Supervisor Manager'),
    'Rsync Manager': $gettext('Rsync Manager'),
    'Frp Manager': $gettext('Frp Manager'),
  }

  return titles[key] || key
}
