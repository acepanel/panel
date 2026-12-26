import { useQuery } from '@tanstack/react-query'
import { Card, Typography } from 'antd'
import { useOutletContext, useParams } from 'react-router'

import dotnetApi from '@/api/panel/environment/dotnet'
import goApi from '@/api/panel/environment/go'
import javaApi from '@/api/panel/environment/java'
import nodejsApi from '@/api/panel/environment/nodejs'
import pythonApi from '@/api/panel/environment/python'
import FormSection from '@/components/system/FormSection'
import LoadState from '@/components/system/LoadState'
import PageContainer from '@/components/system/PageContainer'
import type { PageRoute } from '@/types/router'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

import CliButton from './CliButton'
import { useEnvTitle } from './hooks/useEnvTitle'
import MirrorField from './MirrorField'

interface Mirror {
  get: (slug: string) => Promise<string>
  set: (slug: string, value: string) => Promise<unknown>
  tip: string
  options: { label: string; value: string }[]
}

interface Runtime {
  /** 没有可设置的项时显示 */
  description?: string
  setCli: (slug: string) => Promise<unknown>
  /** 依赖下载源配置，没有的语言不显示 */
  mirror?: Mirror
}

const getRuntimes = (): Record<string, Runtime> => ({
  go: {
    setCli: goApi.setCli,
    mirror: {
      get: goApi.getProxy,
      set: goApi.setProxy,
      tip: $gettext(
        'GOPROXY is used to configure the Go module proxy. Using a domestic mirror can speed up dependency downloads.',
      ),
      options: [
        {
          label: $gettext('Official (proxy.golang.org)'),
          value: 'https://proxy.golang.org,direct',
        },
        { label: $gettext('China - Qiniu (goproxy.cn)'), value: 'https://goproxy.cn,direct' },
        {
          label: $gettext('China - Alibaba (mirrors.aliyun.com)'),
          value: 'https://mirrors.aliyun.com/goproxy/,direct',
        },
        {
          label: $gettext('China - Tencent (mirrors.tencent.com)'),
          value: 'https://mirrors.tencent.com/go/,direct',
        },
      ],
    },
  },
  nodejs: {
    setCli: nodejsApi.setCli,
    mirror: {
      get: nodejsApi.getRegistry,
      set: nodejsApi.setRegistry,
      tip: $gettext(
        'npm registry is used to configure the npm package source. Using a domestic mirror can speed up package downloads.',
      ),
      options: [
        { label: $gettext('Official (registry.npmjs.org)'), value: 'https://registry.npmjs.org/' },
        {
          label: $gettext('China - npmmirror (npmmirror.com)'),
          value: 'https://registry.npmmirror.com/',
        },
        {
          label: $gettext('China - Tencent (mirrors.tencent.com)'),
          value: 'https://mirrors.tencent.com/npm/',
        },
        {
          label: $gettext('China - Huawei (repo.huaweicloud.com)'),
          value: 'https://repo.huaweicloud.com/repository/npm/',
        },
      ],
    },
  },
  python: {
    setCli: pythonApi.setCli,
    mirror: {
      get: pythonApi.getMirror,
      set: pythonApi.setMirror,
      tip: $gettext(
        'pip mirror is used to configure the Python package source. Using a domestic mirror can speed up package downloads.',
      ),
      options: [
        { label: $gettext('Official (pypi.org)'), value: 'https://pypi.org/simple' },
        {
          label: $gettext('China - Alibaba (mirrors.aliyun.com)'),
          value: 'https://mirrors.aliyun.com/pypi/simple/',
        },
        {
          label: $gettext('China - Tencent (mirrors.tencent.com)'),
          value: 'https://mirrors.tencent.com/pypi/simple/',
        },
        {
          label: $gettext('China - Tsinghua (tuna.tsinghua.edu.cn)'),
          value: 'https://pypi.tuna.tsinghua.edu.cn/simple',
        },
        {
          label: $gettext('China - USTC (pypi.mirrors.ustc.edu.cn)'),
          value: 'https://pypi.mirrors.ustc.edu.cn/simple/',
        },
      ],
    },
  },
  java: {
    description: $gettext(
      'Amazon Corretto is a no-cost, multiplatform, production-ready distribution of the Open Java Development Kit (OpenJDK).',
    ),
    setCli: javaApi.setCli,
  },
  dotnet: {
    description: $gettext(
      '.NET is a free, open-source, cross-platform framework for building modern apps and powerful cloud services.',
    ),
    setCli: dotnetApi.setCli,
  },
})

export default function RuntimeView() {
  const slug = useParams().slug!
  const runtime = useOutletContext<PageRoute>().runtime!
  const title = useEnvTitle(runtime)
  const { description, setCli, mirror } = getRuntimes()[runtime]!
  const header = { title, extra: <CliButton setCli={() => setCli(slug)} /> }

  return (
    <PageContainer showFooter bare>
      {mirror ? (
        <FormSection {...header}>
          <MirrorSetting runtime={runtime} slug={slug} mirror={mirror} />
        </FormSection>
      ) : (
        <Card {...header}>
          <Typography.Text type="secondary">{description}</Typography.Text>
        </Card>
      )}
    </PageContainer>
  )
}

interface MirrorSettingProps {
  runtime: string
  slug: string
  mirror: Mirror
}

function MirrorSetting({ runtime, slug, mirror }: MirrorSettingProps) {
  const { get, set, tip, options } = mirror
  const queryKey = [runtime, 'mirror', slug]
  const { data, error, refetch } = useQuery({ queryKey, queryFn: () => muteAlert(() => get(slug)) })
  if (data === undefined) return <LoadState error={error} onRetry={refetch} />

  const handleSave = async (value: string) => {
    await set(slug, value)
    queryClient.setQueryData(queryKey, value)
  }

  return <MirrorField required value={data} save={handleSave} tip={tip} options={options} />
}
