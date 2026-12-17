'use strict';

/**
 * Abort upstream discovery when the client closes the response before it has
 * finished. Normal finish (writableEnded=true) does not abort.
 */
function abortOnResponseClose(res, controller) {
  const onClose = () => {
    if (!res.writableEnded) {
      try { controller.abort(); } catch (_) { /* ignore */ }
    }
  };
  res.once('close', onClose);
  return () => res.removeListener('close', onClose);
}

module.exports = {
  abortOnResponseClose,
};
