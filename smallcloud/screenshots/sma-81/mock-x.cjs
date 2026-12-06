// Test-only preload for the throwaway backend (node -r ./mock-x.cjs).
// Stands in for X's OAuth 1.0a so a reconnect can run end to end on a
// local stack with no X app: the three twitter-api-v2 calls the X provider
// makes to connect (generateAuthLink, login, v2.me) answer locally.
// "X's" consent page is mock-x-authorize.cjs on :4381, which sends the
// browser back to the real callback page with a verifier, as X does. Everything else (routes, Redis state, the callback page, the
// integration update, the redirect to the desk) is the real code.
const { TwitterApi } = require('twitter-api-v2');
const http = require('http');

const ME = {
  id: process.env.MOCK_X_USER_ID || 'sma81-x-internal',
  username: 'viper_fx',
  name: 'Tharshan',
  verified: false,
  profile_image_url: '',
};

TwitterApi.prototype.generateAuthLink = async function (callback) {
  const token = `mock-${Date.now()}`;
  const url = `http://localhost:4381/authorize?oauth_token=${token}&cb=${encodeURIComponent(callback)}`;
  console.log(`[mock-x] generateAuthLink -> ${url}`);
  return { url, oauth_token: token, oauth_token_secret: 'mock-secret' };
};

TwitterApi.prototype.login = async function (verifier) {
  console.log(`[mock-x] login verifier=${verifier}`);
  const client = new TwitterApi('mock-bearer');
  client.v2.me = async () => {
    console.log(`[mock-x] v2.me -> id ${ME.id} @${ME.username}`);
    return { data: ME };
  };
  return {
    client,
    accessToken: 'mock-access-token',
    accessSecret: 'mock-access-secret',
  };
};

