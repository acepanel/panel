import { Divider } from 'antd'

import { $gettext } from '@/utils/gettext'

const year = new Date().getFullYear()

interface FooterLinkProps {
  href: string
  children: string
}

function FooterLink({ href, children }: FooterLinkProps) {
  return (
    <a
      className="text-inherit hover:text-brand-hover hover:underline"
      rel="noreferrer"
      target="_blank"
      href={href}
    >
      {children}
    </a>
  )
}

export default function AppFooter() {
  return (
    <footer className="flex flex-col items-center gap-1 text-center text-text-tertiary">
      <p>
        © 2022 - {year} <FooterLink href="https://acepanel.net/">{$gettext('AcePanel')}</FooterLink>{' '}
        {$gettext('All Rights Reserved.')}
      </p>
      <div className="flex flex-wrap items-center justify-center">
        <FooterLink href="https://jq.qq.com/?_wv=1027&k=I1oJKSTH">
          {`${$gettext('QQ Group')} 12370907`}
        </FooterLink>
        <Divider orientation="vertical" />
        <FooterLink href="https://acepanel.net">{$gettext('Website')}</FooterLink>
        <Divider orientation="vertical" />
        <FooterLink href="https://tom.moe/c/technical/acepanel">{$gettext('Community')}</FooterLink>
        <Divider orientation="vertical" />
        <FooterLink href="https://afdian.com/a/tnborg">{$gettext('Sponsor')}</FooterLink>
      </div>
    </footer>
  )
}
