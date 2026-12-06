import { afterEach, describe, expect, it, vi } from 'vitest';
import { Integration } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { XProvider } from '@gitroom/nestjs-libraries/integrations/social/x.provider';
import { XDto } from '@gitroom/nestjs-libraries/dtos/posts/providers-settings/x.dto';
import { weightedLength } from '@gitroom/helpers/utils/count.length';

// The tweet body finalizePost sends to POST /2/tweets, for a confirmed attempt.
const tweetBody = async (settings: Record<string, any>, message: string) => {
  const provider = new XProvider();
  const fetch = vi
    .spyOn(provider, 'fetch')
    .mockResolvedValue(
      new Response(JSON.stringify({ data: { id: '1996069200000000099' } }))
    );

  const result = await provider.finalizePost(
    'token:secret',
    {
      message,
      settings,
      mediaIds: [],
      processingIds: [],
      attempting: true,
      confirmed: true,
    },
    { profile: 'someone' } as Integration
  );

  expect(result).toMatchObject({
    status: 'completed',
    postId: '1996069200000000099',
  });
  expect(fetch).toHaveBeenCalledTimes(1);
  const [url, init] = fetch.mock.calls[0];
  expect(url).toBe('https://api.x.com/2/tweets');
  return JSON.parse(init!.body as string);
};

describe('XProvider.finalizePost', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('publishes a quote post with the quoted post link at the end', async () => {
    const body = await tweetBody(
      { quote_tweet_id: '1996069200000000001' },
      'My take on this'
    );

    // no quote_tweet_id field: it needs X's Enterprise plan
    expect(body).toEqual({
      text: 'My take on this https://x.com/i/status/1996069200000000001',
      made_with_ai: false,
      paid_partnership: false,
    });
  });

  it('quotes with the link alone when there is no text', async () => {
    const body = await tweetBody({ quote_tweet_id: '1996069200000000001' }, '');

    expect(body.text).toBe('https://x.com/i/status/1996069200000000001');
  });

  it('keeps the quote when links are stripped from X posts', async () => {
    vi.stubEnv('STRIP_LINKS_FROM_X_POSTS', 'true');

    const body = await tweetBody(
      { quote_tweet_id: '1996069200000000001' },
      'My take https://example.com/a on this'
    );

    expect(body.text).toBe(
      'My take on this https://x.com/i/status/1996069200000000001'
    );
  });

  it('adds no quote link on a post without one', async () => {
    const body = await tweetBody({}, 'Just a post');

    expect(body).toEqual({
      text: 'Just a post',
      made_with_ai: false,
      paid_partnership: false,
    });
  });
});

describe('XProvider.postPending', () => {
  it('carries quote_tweet_id to finalizePost', async () => {
    const provider = new XProvider();
    vi.spyOn(provider as any, 'getClient').mockResolvedValue({});

    const [response] = await provider.postPending(
      'group',
      'token:secret',
      [
        {
          id: 'post-1',
          message: '<p>My take on this</p>',
          settings: {
            who_can_reply_post: 'everyone',
            quote_tweet_id: '1996069200000000001',
          },
          media: [],
        } as any,
      ],
      { profile: 'someone' } as Integration
    );

    expect(response.pendingData.settings.quote_tweet_id).toBe(
      '1996069200000000001'
    );
    expect(response.pendingData.message).toBe('My take on this');
  });
});

describe('XDto.quote_tweet_id', () => {
  const errors = async (quote_tweet_id: unknown) =>
    (
      await validate(
        plainToInstance(XDto, {
          who_can_reply_post: 'everyone',
          quote_tweet_id,
        })
      )
    ).map((error) => error.property);

  it('takes a tweet id', async () => {
    expect(await errors('1996069200000000001')).toEqual([]);
    expect(await errors(undefined)).toEqual([]);
  });

  it('refuses anything that is not a tweet id', async () => {
    expect(
      await errors('https://x.com/someone/status/1996069200000000001')
    ).toEqual(['quote_tweet_id']);
    expect(await errors('12a')).toEqual(['quote_tweet_id']);
  });
});

describe('XProvider.maxLength', () => {
  const provider = new XProvider();

  it('keeps room for the quote link (a space and 23 characters)', () => {
    expect(provider.maxLength(false, {})).toBe(280);
    expect(
      provider.maxLength(false, { quote_tweet_id: '1996069200000000001' })
    ).toBe(256);
    expect(
      provider.maxLength(true, { quote_tweet_id: '1996069200000000001' })
    ).toBe(3976);
  });

  it('counts the appended link as X does', () => {
    const text = 'a'.repeat(256);
    const sent = `${text} https://x.com/i/status/1996069200000000001`;
    expect(weightedLength(sent)).toBe(280);
  });
});

describe('XProvider.quoteSettings', () => {
  const provider = new XProvider();

  it('reads the tweet id from a post link on x.com or twitter.com', () => {
    for (const url of [
      'https://x.com/someone/status/1996069200000000001',
      'https://twitter.com/someone/status/1996069200000000001?s=20',
      'https://www.x.com/someone/status/1996069200000000001/photo/1',
      'https://mobile.twitter.com/some_one/statuses/1996069200000000001',
      'https://x.com/i/status/1996069200000000001',
      'https://x.com/i/web/status/1996069200000000001#top',
      '  https://x.com/someone/status/1996069200000000001  ',
    ]) {
      expect(provider.quoteSettings(url)).toEqual({
        quote_tweet_id: '1996069200000000001',
      });
    }
  });

  it('refuses a link that is not a post on X', () => {
    for (const url of [
      'https://x.com/someone',
      'https://example.com/someone/status/1996069200000000001',
      'https://x.com.evil.example/someone/status/1996069200000000001',
      'https://x.com/someone/status/12a',
      '1996069200000000001',
    ]) {
      expect(provider.quoteSettings(url)).toBeUndefined();
    }
  });

  it('clears the quote without a url', () => {
    expect(provider.quoteSettings()).toEqual({ quote_tweet_id: undefined });
  });
});

describe('XProvider.postedAt', () => {
  const provider = new XProvider();

  it('reads when a post was made from its id', () => {
    // the id and created_at of X's own snowflake example
    expect(provider.postedAt('1541815603606036480')?.toISOString()).toBe(
      '2022-06-28T16:07:40.105Z'
    );
  });

  it('gives nothing for an id that is not a snowflake', () => {
    expect(provider.postedAt('42')).toBeUndefined();
    expect(provider.postedAt('abc')).toBeUndefined();
  });
});

describe('XProvider.sourcePost', () => {
  afterEach(() => vi.unstubAllGlobals());
  // the syndication call is stubbed, nothing leaves the test
  const read = async (body: object, status = 200, id = '1541815603606036480') => {
    const fetch = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(body), { status }));
    vi.stubGlobal('fetch', fetch);
    return { fetch, post: await new XProvider().sourcePost(id) };
  };
  const tweet = {
    __typename: 'Tweet',
    text: '@bob 👋 a &lt; b &amp;amp; c https://t.co/one https://t.co/pic',
    display_text_range: [5, 44],
    created_at: '2026-12-06T15:00:00.000Z',
    favorite_count: 12,
    conversation_count: 3,
    user: { name: 'Ada K', screen_name: 'adak', profile_image_url_https: 'https://pbs.twimg.com/a.jpg' },
    entities: {
      urls: [{ url: 'https://t.co/one', expanded_url: 'https://example.com/?a=1&b=2' }],
      media: [{ url: 'https://t.co/pic' }],
    },
    mediaDetails: [
      { type: 'photo', media_url_https: 'https://pbs.twimg.com/1.jpg', ext_alt_text: 'A chart' },
      { type: 'video', media_url_https: 'https://pbs.twimg.com/2.jpg' },
    ],
  };

  it('reads a post from the syndication endpoint, with no credentials', async () => {
    const { fetch, post } = await read(tweet);
    expect(post).toEqual({
      id: '1541815603606036480',
      text: '👋 a < b &amp; c https://example.com/?a=1&b=2',
      truncated: false,
      createdAt: '2026-12-06T15:00:00.000Z',
      likes: 12,
      replies: 3,
      author: { name: 'Ada K', handle: 'adak', picture: 'https://pbs.twimg.com/a.jpg' },
      media: [
        { type: 'image', url: 'https://pbs.twimg.com/1.jpg', alt: 'A chart' },
        { type: 'video', url: 'https://pbs.twimg.com/2.jpg', alt: undefined },
      ],
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    const url = new URL(fetch.mock.calls[0][0]);
    expect(url.origin + url.pathname).toBe('https://cdn.syndication.twimg.com/tweet-result');
    // react-tweet's getToken
    expect(url.searchParams.get('token')).toBe(
      ((Number('1541815603606036480') / 1e15) * Math.PI).toString(6 ** 2).replace(/(0+|\.)/g, '')
    );
    expect(fetch.mock.calls[0][1]).not.toHaveProperty('headers');
  });

  it('drops the link of its own media and marks a long post as cut', async () => {
    const { post } = await read({ ...tweet, text: 'hi https://t.co/pic', display_text_range: undefined, note_tweet: { id: '1' } });
    expect(post).toMatchObject({ text: 'hi', truncated: true });
  });

  it('is undefined for a post that is gone', async () => {
    expect((await read({}, 404)).post).toBeUndefined();
    expect((await read({})).post).toBeUndefined();
    expect((await read({ __typename: 'TweetTombstone' })).post).toBeUndefined();
  });

  it('asks nothing for an id that is not one of X', async () => {
    const { fetch, post } = await read(tweet, 200, 'abc');
    expect(post).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('throws when X refuses or answers in another shape', async () => {
    await expect(read({}, 429)).rejects.toThrow('429');
    await expect(read({ hello: 1 })).rejects.toThrow('another shape');
  });
});
