import { getOpenWAConnection, openWAError, openWARequest } from './openwaConnection';

export interface WhatsAppAutomateConfig {
  enabled: boolean;
  url: string;
  apiKey?: string;
  sessionId?: string;
  mock?: boolean;
  skipTyping?: boolean;
  verifiedSessionId?: string;
}
export interface WhatsAppSendResult {
  success: boolean;
  status: 'success' | 'failed_no_whatsapp' | 'failed_error';
  error?: string;
  deliveryUncertain?: boolean;
}

/** Only a positive contact lookup means a number is absent from WhatsApp. */
export const sendAutomatedWhatsApp = async (
  phoneWithCode: string,
  message: string,
  config: WhatsAppAutomateConfig,
): Promise<WhatsAppSendResult> => {
  if (!config.enabled) return { success: false, status: 'failed_error', error: 'WhatsApp sending is disabled.' };
  if (config.mock)
    return phoneWithCode.endsWith('99') || phoneWithCode.includes('999')
      ? { success: false, status: 'failed_no_whatsapp', error: 'Mock: number is not on WhatsApp.' }
      : { success: true, status: 'success' };
  let sending = false;
  try {
    const cleanPhone = phoneWithCode.replace(/\D/g, '');
    if (cleanPhone.length < 10 || cleanPhone.length > 15)
      throw new Error('Enter a valid phone number with country code.');
    let rawSessionId = config.verifiedSessionId?.trim();
    if (!rawSessionId) {
      const connection = await getOpenWAConnection(config);
      if (!connection.ready || !connection.session) throw new Error(connection.message);
      rawSessionId = connection.session.id;
    }
    const sessionId = encodeURIComponent(rawSessionId);
    const { response: contactResponse, data: contact } = await openWARequest<{ exists: boolean; whatsappId?: string }>(
      config,
      '/sessions/' + sessionId + '/contacts/check/' + cleanPhone,
    );
    if (!contactResponse.ok) throw new Error(openWAError(contactResponse, contact));
    if (contact?.exists === false)
      return { success: false, status: 'failed_no_whatsapp', error: 'No WhatsApp account. Call this client.' };
    if (contact?.exists !== true) throw new Error('OpenWA could not confirm this number. Try again when connected.');
    sending = true;
    const { response, data } = await openWARequest(
      config,
      '/sessions/' + sessionId + '/messages/send-text',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chatId: contact.whatsappId || cleanPhone + '@c.us',
          text: message,
          ...(config.skipTyping ? { skipTyping: true } : {}),
        }),
      },
      60000,
    );
    if (response.ok) return { success: true, status: 'success' };
    // A server failure may occur after WhatsApp accepts the message. Do not blindly resend.
    return {
      success: false,
      status: 'failed_error',
      error: openWAError(response, data),
      deliveryUncertain: response.status >= 500,
    };
  } catch (error) {
    return {
      success: false,
      status: 'failed_error',
      deliveryUncertain: sending,
      error: sending
        ? 'Delivery could not be confirmed. Check the WhatsApp chat before sending again.'
        : error instanceof Error
          ? error.message
          : String(error),
    };
  }
};

/** Uses the same authentication and session selection as the actual sender. */
export const testWhatsAppConnection = async (
  config: WhatsAppAutomateConfig,
): Promise<{ success: boolean; message: string }> => {
  if (config.mock) return { success: true, message: 'Mock connection enabled.' };
  try {
    const connection = await getOpenWAConnection(config);
    return { success: connection.ready, message: connection.message };
  } catch (error) {
    return { success: false, message: error instanceof Error ? error.message : String(error) };
  }
};
