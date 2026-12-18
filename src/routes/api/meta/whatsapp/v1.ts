import type { WhatsAppWebhookPayload } from '#/interfaces/whatsapp';

import { createFileRoute } from '@tanstack/react-router';
import { responseSuccessful, responseError } from '#/utils/http';
import { processData } from '#/utils/processData';
import { env } from 'cloudflare:workers';
import { log, createUser, getUser } from '#/utils/supabaseFunctions';

interface Props {
  request: Request;
  context?: any;
}

interface UserJsonMessage {
  id: string;
  name: string;
  agreed_terms: boolean;
  status: string | null;
  status_updated_at: string;
}
// interface UserJson {
//   error: boolean;
//   message?: Array<UserJsonMessage>;
// }

export const Route = createFileRoute('/api/meta/whatsapp/v1')({
  server: {
    handlers: {
      POST: async (props) => {
        const { request, context }: Props = props;
        try {
          // EJEMPLO DE MENSAJE RECIBIDO
          // {
          //   "object": "whatsapp_business_account",
          //   "entry": [
          //     {
          //       "id": "2546228689186100",
          //       "changes": [
          //         {
          //           "value": {
          //             "messaging_product": "whatsapp",
          //             "metadata": {
          //               "display_phone_number": "573018940435",
          //               "phone_number_id": "1358942023963843"
          //             },
          //             "contacts": [
          //               {
          //                 "profile": {
          //                   "name": "David Ríos",
          //                   "username": "dfrios"
          //                 },
          //                 "wa_id": "573003255454",
          //                 "user_id": "CO.1738011794994683"
          //               }
          //             ],
          //             "messages": [
          //               {
          //                 "from": "573003255454",
          //                 "from_user_id": "CO.1738011794994683",
          //                 "id": "wamid.HBgMNTczMDAzMjU1NDU0FQIAEhgWM0VCMEY3NkVENUM0RTcyQzMxQkFDRQA=",
          //                 "timestamp": "1790516228",
          //                 "text": {
          //                   "body": "Este es otro mensaje de prueba enviado a Pluvia"
          //                 },
          //                 "type": "text"
          //               }
          //             ]
          //           },
          //           "field": "messages"
          //         }
          //       ]
          //     }
          //   ]
          // }

          const receivedData: WhatsAppWebhookPayload = await request.json();

          context.waitUntil(
            log('meta', 'pluvia', receivedData as unknown as Record<string, string>).catch(
              (error) => {
                console.error('Logging error:', error);
              },
            ),
          );

          /**
           * Obtiene información del JSON enviado por Meta
           */
          const username =
            receivedData.entry[0]?.changes[0]?.value?.contacts[0]?.profile?.username ?? '';
          const nameFromWhatsApp =
            receivedData.entry[0]?.changes[0]?.value?.contacts[0]?.profile?.name ?? '';
          const cellphone = receivedData.entry[0]?.changes[0]?.value?.contacts[0]?.wa_id;

          // console.debug('username', username);
          // console.debug('name', name);
          // console.debug('cellphone', cellphone);

          /**
           * Si por algún motivo el JSON enviado por Meta no tiene número celular o username, termina la aplicación
           */
          if (!cellphone || !username) {
            context.waitUntil(
              log('pluvia', 'pluvia', {
                error: 'Invalid webhook payload: missing cellphone',
              })
                .catch((error) => {
                  console.error('Logging error:', error);
                })
                .finally(() => {
                  return false;
                }),
            );
          }

          context.waitUntil(
            (async () => {
              /**
               * Busca el usuario en la base de datos
               */
              const responseGetUser = await getUser(cellphone, username);
              const databaseUser: Record<string, any> = await responseGetUser.json();
              // console.debug('databaseUser', databaseUser);

              /**
               * Si el usuario no existe en la base de datos, lo crea
               */
              let userId = databaseUser.message?.[0]?.id ?? '';
              if (userId === '') {
                const responseCreateUser = await createUser(cellphone, username, '');
                userId =
                  typeof responseCreateUser.message === 'string' ? responseCreateUser.message : '';
                console.debug('userId', userId);
              }

              /**
               * Procesa los datos
               */
              const user = {
                id: userId,
                cellphone,
                nameFromWhatsApp,
                name: databaseUser.message?.[0]?.name ?? '',
                agreedTerms: databaseUser.message?.[0]?.agreed_terms ?? false,
                status: JSON.parse(databaseUser.message?.[0]?.status ?? 'null'),
              };
              console.debug('>> user', user);
              const processedData = await processData(
                user.id,
                user.cellphone,
                user.nameFromWhatsApp,
                user.name,
                user.agreedTerms,
                user.status,
                receivedData.entry[0]?.changes[0]?.value?.messages?.[0]?.text?.body ?? '',
                // receivedData as unknown as Record<string, string>,
              );
              console.debug('>> processedData', processedData);
            })(),
          );

          // // Procesa los datos
          // const processedData = await processData(
          //   user.id,
          //   user.name,
          //   user.agreedTerms,
          //   user.status,
          //   receivedData.entry[0]?.changes[0]?.value?.messages?.[0]?.text?.body ?? '',
          //   // receivedData as unknown as Record<string, string>,
          // );

          // if (!processedData.ok) {
          //   return responseError('DATA_ERROR', `Supabase function error: ${processedData.message}`);
          // }

          return responseSuccessful('OK', {});
          // return responseSuccessful('OK', newSnapshot);
        } catch (error: unknown) {
          return responseError(
            'DATA_ERROR',
            `Error has been caught: ${error instanceof Error ? error.message : error}`,
          );
        }
      },

      // La petición GET es para la validación del API de WhatsApp
      GET: async (props) => {
        const { request } = props;
        const VERIFICATION_TOKEN = env.WHATSAPP_VERIFICATION_TOKEN;

        try {
          const url = new URL(request.url);
          const mode = url.searchParams.get('hub.mode');
          const challenge = url.searchParams.get('hub.challenge');
          const verifyToken = url.searchParams.get('hub.verify_token');

          if (mode === 'subscribe' && verifyToken === VERIFICATION_TOKEN && challenge) {
            return new Response(challenge, { status: 200 });
          }

          return responseError('DATA_ERROR', 'Verification failed');
        } catch (error: unknown) {
          return responseError(
            'DATA_ERROR',
            `Error has been caught: ${error instanceof Error ? error.message : error}`,
          );
        }
      },

      // El resto de peticiones HTTP no son aceptadas
      PUT: () => {
        return responseError('METHOD_NOT_ALLOWED', 'Method not allowed');
      },
      DELETE: () => {
        return responseError('METHOD_NOT_ALLOWED', 'Method not allowed');
      },
      PATCH: () => {
        return responseError('METHOD_NOT_ALLOWED', 'Method not allowed');
      },
      OPTIONS: () => {
        return responseError('METHOD_NOT_ALLOWED', 'Method not allowed');
      },
      HEAD: () => {
        return responseError('METHOD_NOT_ALLOWED', 'Method not allowed');
      },
    },
  },
});
