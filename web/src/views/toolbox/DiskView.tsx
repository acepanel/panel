import SubTabs from '@/components/system/SubTabs'
import { $gettext } from '@/utils/gettext'

import DiskList from './disk/DiskList'
import FstabView from './disk/FstabView'
import LvmView from './disk/LvmView'
import RaidView from './disk/RaidView'
import SmartView from './disk/SmartView'

export default function DiskView() {
  return (
    <SubTabs
      items={[
        { key: 'disk', label: $gettext('Disk Management'), children: <DiskList /> },
        { key: 'fstab', label: $gettext('Auto-mount (fstab)'), children: <FstabView /> },
        { key: 'lvm', label: 'LVM', children: <LvmView /> },
        { key: 'smart', label: 'SMART', children: <SmartView /> },
        { key: 'raid', label: 'RAID', children: <RaidView /> },
      ]}
    />
  )
}
