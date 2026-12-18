import { setup, assign } from 'xstate';

interface Message {
  type: 'MESSAGE';
  cellphone: string;
  nameFromWhatsApp: string;
  name: string;
  agreedTerms: boolean;
  message: string;
}
interface Cancel {
  type: 'CANCEL';
}

const pluviaWorkflow = setup({
  types: {
    context: {} as {
      cellphone: string;
      nameFromWhatsApp: string;
      name: string;
      agreedTerms: string;
      task: string;
    },
    events: {} as Message | Cancel,
  },
  guards: {
    isNameSet: ({ context, event }) => {
      const output = event.type === 'MESSAGE' && context.name.trim() !== '';
      console.debug('** isNameSet:', output);
      return output;
    },
  },
  actions: {
    logTransition: (_, params: { step: string; message: string }) => {
      console.debug(
        'logTransition',
        `[${new Date().toISOString()}] state=${params.step} message="${params.message}"`,
      );
    },
    resetContext: assign({
      cellphone: undefined,
      nameFromWhatsApp: undefined,
      name: undefined,
      agreedTerms: undefined,
      task: undefined,
    }),
  },
}).createMachine({
  id: 'pluvia',
  initial: 'awaitingFirstMessage',
  context: { cellphone: '', nameFromWhatsApp: '', name: '', agreedTerms: '', task: '' },
  on: {
    CANCEL: {
      target: '.awaitingFirstMessage',
      actions: [
        'resetContext',
        { type: 'logTransition', params: { step: 'cancel', message: 'CANCEL' } },
      ],
    },
  },
  states: {
    awaitingFirstMessage: {
      on: {
        MESSAGE: [
          {
            guard: 'isNameSet',
            target: '#pluvia.awaitingName',
            actions: [
              assign({
                cellphone: ({ event }) => event.cellphone,
                nameFromWhatsApp: ({ event }) => event.nameFromWhatsApp,
                name: ({ event }) => event.name,
                agreedTerms: ({ event }) => String(event.agreedTerms),
              }),
              {
                type: 'logTransition',
                params: ({ event }) => ({
                  step: 'awaitingFirstMessage',
                  message: `El usuario con cel ${event.cellphone} y nombre "${event.name}" ya tiene configurado su nombre`,
                }),
              },
            ],
          },
          {
            actions: [
              assign({
                cellphone: ({ event }) => event.cellphone,
                nameFromWhatsApp: ({ event }) => event.nameFromWhatsApp,
                name: ({ event }) => event.name,
                agreedTerms: ({ event }) => String(event.agreedTerms),
              }),
              {
                type: 'logTransition',
                params: ({ event }) => ({
                  step: 'awaitingFirstMessage',
                  message: `El usuario con cel ${event.cellphone} no ha configurado su nombre`,
                }),
              },
            ],
          },
        ],
      },
    },
    awaitingName: {
      on: {
        MESSAGE: {
          target: '#pluvia.awaitingFirstMessage',
          actions: [
            assign({ task: ({ event }) => event.message }),
            {
              type: 'logTransition',
              params: ({ event }) => ({ step: 'Second message', message: event.message }),
            },
          ],
        },
      },
    },
  },
});

export { pluviaWorkflow };
