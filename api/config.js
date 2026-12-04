module.exports = function handler(_request, response) {
  const url = process.env.SUPABASE_URL;
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;

  response.setHeader("Cache-Control", "no-store");

  if (!url || !publishableKey) {
    return response.status(503).json({
      configured: false,
      message: "The database connection has not been configured yet."
    });
  }

  return response.status(200).json({
    configured: true,
    url,
    publishableKey
  });
};
