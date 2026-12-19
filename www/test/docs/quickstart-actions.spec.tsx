// @vitest-environment jsdom
import { fireEvent, render } from '@testing-library/react';
import posthog from 'posthog-js';
import { expect, test, vi } from 'vitest';
import { QuickstartActions } from '../../src/components/docs/QuickstartActions';

vi.mock('posthog-js', () => ({ default: { capture: vi.fn() } }));

test('only the quickstart video and local starter link count once per visit', () => {
  window.history.replaceState(null, '', '/docs/react/start/quick?private=1');
  const view = render(
    <>
      <video poster="/video/docs/quickstart-chat-react-poster.png" />
      <video poster="/other.png" />
      <a
        href="/quickstart/react.zip"
        onClick={(event) => event.preventDefault()}
      >
        Starter
      </a>
      <QuickstartActions sdk="react" />
    </>,
  );
  const [hero, other] = view.container.querySelectorAll('video');

  fireEvent.play(other);
  fireEvent.play(hero);
  fireEvent.play(hero);
  fireEvent.ended(hero);
  fireEvent.click(view.getByText('Starter'));
  view.unmount();
  fireEvent.play(hero);

  expect(vi.mocked(posthog.capture).mock.calls).toEqual(
    ['video_play', 'video_end', 'starter_click'].map((action) => [
      'docs:quickstart_action',
      { framework: 'react', action, source_page: '/docs/react/start/quick' },
    ]),
  );
});

test.each(['angular', 'react'] as const)(
  '%s measures agent and live setup choices separately from a completed stream',
  (sdk) => {
    window.history.replaceState(null, '', `/docs/${sdk}/start/quick`);
    const view = render(
      <div onClick={(event) => event.preventDefault()}>
        <a href="#build-with-your-agent">Agent</a>
        <a href="#use-a-real-model">
          <strong>Live setup</strong>
        </a>
        <QuickstartActions sdk={sdk} />
      </div>,
    );

    fireEvent.click(view.getByText('Agent'));
    fireEvent.click(view.getByText('Live setup'));
    fireEvent.click(view.getByText('Live setup'));
    view.unmount();

    expect(vi.mocked(posthog.capture).mock.calls).toEqual(
      ['agent_click', 'live_setup_click'].map((action) => [
        'docs:quickstart_action',
        { action, framework: sdk, source_page: `/docs/${sdk}/start/quick` },
      ]),
    );
  },
);
