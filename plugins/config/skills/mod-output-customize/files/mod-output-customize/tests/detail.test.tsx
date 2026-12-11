import { expect, test } from 'claude-code/testing'

/** 詳細の節がある応答 */
const REPLY = {
  text: ['### 概要', '', '- 要点', '', '### 詳細', '', '細かい説明', '', '### まとめ', '', 'まとめの文'].join('\n'),
  isFirstOfReply: true,
}

const SURFACES = ['terminal', 'desktop'] as const

test('詳細の節は閉じて描き、押すと開閉する', async ($, on) => {
  on('store.get', () => ({ value: undefined }))
  on('env.get', () => ({ value: undefined }))

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({
      plugin: 'mod-output-customize',
      surface,
      component: 'AssistantMessage',
      requestId: `detail-${surface}`,
      viewport: { columns: 100, rows: 30, isFullscreen: true },
      props: REPLY,
    })
    const detail = () => ui.find({ type: 'Markdown', text: /細かい説明/ })
    const rules = () => ui.findAll({ type: 'Text', text: /^-+$/ })

    expect(await detail()).toBeUndefined()
    expect(await ui.find({ type: 'Markdown', text: /要点/ })).toBeDefined()
    expect(await ui.find({ type: 'Markdown', text: /まとめの文/ })).toBeDefined()

    await ui.press({ key: 'toggle-detail' })
    expect(await detail()).toBeDefined()
    // 開いた詳細は、前後の線で範囲を示す。線の長さは端末の幅の半分
    expect((await rules()).length).toBe(2)
    expect(await ui.find({ type: 'Text', text: new RegExp(`^-{50}$`) })).toBeDefined()

    await ui.press({ key: 'toggle-detail' })
    expect(await detail()).toBeUndefined()
    expect((await rules()).length).toBe(0)

    await ui.unmount()
  }
})

test('応答カスタムが OFF なら、詳細の節を畳まない', async ($, on) => {
  on('store.get', () => ({ value: false }))
  let isEngineDrawn = false
  on('ui.render', { component: 'AssistantMessage' }, ($, e) => {
    isEngineDrawn = true
    const { Text } = $.ui.resolve(e)
    return <Text>{e.props.text}</Text>
  })

  const ui = await $.ui.mount({
    plugin: 'mod-output-customize',
    surface: 'terminal',
    component: 'AssistantMessage',
    props: REPLY,
  })

  expect(isEngineDrawn).toBe(true)
  expect(await ui.find({ type: 'Button' })).toBeUndefined()
  await ui.unmount()
})

test('全画面でない端末は押せないので、詳細の節を畳まない', async ($, on) => {
  on('store.get', () => ({ value: undefined }))
  on('ui.render', { component: 'AssistantMessage' }, ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>{e.props.text}</Text>
  })

  const ui = await $.ui.mount({
    plugin: 'mod-output-customize',
    surface: 'terminal',
    component: 'AssistantMessage',
    viewport: { columns: 100, rows: 30, isFullscreen: false },
    props: REPLY,
  })

  expect(await ui.find({ type: 'Text', text: /細かい説明/ })).toBeDefined()
  expect(await ui.find({ type: 'Button' })).toBeUndefined()
  await ui.unmount()
})

test('開閉は返答ごとに別々で、片方を開いても他方は閉じたまま', async ($, on) => {
  on('store.get', () => ({ value: undefined }))
  const mount = (requestId: string) =>
    $.ui.mount({ plugin: 'mod-output-customize', surface: 'desktop', component: 'AssistantMessage', requestId, props: REPLY })
  const first = await mount('reply-1')
  const second = await mount('reply-2')

  await first.press({ key: 'toggle-detail' })

  expect(await first.find({ type: 'Markdown', text: /細かい説明/ })).toBeDefined()
  expect(await second.find({ type: 'Markdown', text: /細かい説明/ })).toBeUndefined()

  await first.unmount()
  await second.unmount()
})

for (const name of ['CLAUDE_CODE_DISABLE_MOUSE', 'CLAUDE_CODE_DISABLE_MOUSE_CLICKS']) {
  test(`${name} を設定した端末は押せないので、詳細の節を畳まない`, async ($, on) => {
    on('store.get', () => ({ value: undefined }))
    on('env.get', (_$, e) => ({ value: e.name === name ? '1' : undefined }))
    on('ui.render', { component: 'AssistantMessage' }, ($, e) => {
      const { Text } = $.ui.resolve(e)
      return <Text>{e.props.text}</Text>
    })

    const ui = await $.ui.mount({
      plugin: 'mod-output-customize',
      surface: 'terminal',
      component: 'AssistantMessage',
      viewport: { columns: 100, rows: 30, isFullscreen: true },
      props: REPLY,
    })

    expect(await ui.find({ type: 'Text', text: /細かい説明/ })).toBeDefined()
    expect(await ui.find({ type: 'Button' })).toBeUndefined()
    await ui.unmount()
  })
}
