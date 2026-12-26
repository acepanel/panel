import { DeleteOutlined, PlusOutlined } from '@ant-design/icons'
import { Button, Card, Flex, Form, Input, Radio } from 'antd'
import { useState } from 'react'

import KeyValueEditor from '@/components/common/KeyValueEditor'
import FormGrid from '@/components/system/FormGrid'
import { $gettext } from '@/utils/gettext'

import Section from './Section'
import { generateId, isAuthPathMissing, type BasicAuth, type TabProps } from './setting'

const reveal = (element: HTMLElement | null) =>
  element?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })

interface Props extends TabProps {
  /** 标出没填的目录 */
  showErrors: boolean
}

export default function BasicAuthSection({ setting, patch, showErrors }: Props) {
  const [addedId, setAddedId] = useState<string>()
  const rules = setting.basic_auth
  // 整站规则最多一条
  const siteRule = rules.find((rule) => rule._scope === 'site')

  const patchRule = (id: string, next: Partial<BasicAuth>) =>
    patch({ basic_auth: rules.map((rule) => (rule._id === id ? { ...rule, ...next } : rule)) })

  const scopeOf = (scope: string) => ({ _scope: scope, path: scope === 'site' ? '/' : '' })

  const handleAdd = () => {
    const id = generateId()
    setAddedId(id)
    patch({
      basic_auth: [...rules, { _id: id, users: {}, ...scopeOf(siteRule ? 'dir' : 'site') }],
    })
  }

  return (
    <Section
      title={$gettext('Basic Authentication')}
      description={$gettext(
        'Visitors will need to enter a username and password to access the protected directories.',
      )}
      extra={
        <Button icon={<PlusOutlined />} onClick={handleAdd}>
          {$gettext('Add Rule')}
        </Button>
      }
    >
      {rules.length > 0 && (
        <Flex vertical gap="medium">
          {rules.map((rule, index) => {
            const invalid = showErrors && isAuthPathMissing(rule)
            return (
              <Card
                key={rule._id}
                ref={rule._id === addedId ? reveal : undefined}
                title={`${$gettext('Rule')} #${index + 1}`}
                extra={
                  <Button
                    type="text"
                    size="small"
                    danger
                    icon={<DeleteOutlined />}
                    title={$gettext('Remove')}
                    onClick={() =>
                      patch({ basic_auth: rules.filter((item) => item._id !== rule._id) })
                    }
                  />
                }
              >
                <FormGrid columns={2}>
                  <Form.Item label={$gettext('Scope')}>
                    <Radio.Group
                      value={rule._scope}
                      options={[
                        {
                          label: $gettext('Entire Website'),
                          value: 'site',
                          disabled: !!siteRule && siteRule !== rule,
                        },
                        { label: $gettext('Specific Directory'), value: 'dir' },
                      ]}
                      onChange={(e) => patchRule(rule._id, scopeOf(e.target.value))}
                    />
                  </Form.Item>
                  {rule._scope === 'dir' && (
                    <Form.Item
                      required
                      label={$gettext('Directory')}
                      validateStatus={invalid ? 'error' : undefined}
                      help={
                        invalid &&
                        $gettext('Please enter the directory for basic authentication rules')
                      }
                    >
                      <Input
                        value={rule.path}
                        placeholder="/admin"
                        aria-invalid={invalid}
                        onChange={(e) => patchRule(rule._id, { path: e.target.value })}
                      />
                    </Form.Item>
                  )}
                </FormGrid>
                <Form.Item className="mb-0" label={$gettext('User Credentials')}>
                  <KeyValueEditor
                    value={rule.users}
                    keyPlaceholder={$gettext('Username')}
                    valuePlaceholder={$gettext('Password')}
                    addButtonText={$gettext('Add User')}
                    password
                    onChange={(users) => patchRule(rule._id, { users })}
                  />
                </Form.Item>
              </Card>
            )
          })}
        </Flex>
      )}
    </Section>
  )
}
