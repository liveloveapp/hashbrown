import { expect, test } from 'vitest';
import { readDoc, SDKS } from '../../src/lib/content';

for (const sdk of SDKS) {
  test(`${sdk} presents browser settlement separately from ordinary approval and .NET deployment`, () => {
    const guide = readDoc(sdk, ['concept', 'interrupt-and-resume'])?.body ?? '';
    const native =
      readDoc(sdk, ['platform', 'dotnet-native-tools'])?.body ?? '';

    const recovery = guide.split('### Settle recovered browser work')[1] ?? '';

    expect(recovery).toContain(`/docs/${sdk}/concept/conversation-recovery`);
    expect(readDoc(sdk, ['concept', 'conversation-recovery'])?.body).toContain(
      '<hb-workbench lesson="conversation-recovery">',
    );
    expect(recovery).toContain('order #1041');
    expect(recovery).toContain('pendingConversationRecovery');
    expect(recovery).toContain('resumeConversationRecovery');
    expect(recovery).toContain('browser-result-unavailable');
    expect(recovery).toContain('0.1.0-preview.1');
    expect(native).toContain(
      `/docs/${sdk}/concept/interrupt-and-resume#settle-recovered-browser-work`,
    );
  });
}
