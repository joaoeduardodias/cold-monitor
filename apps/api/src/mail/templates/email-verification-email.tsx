import * as React from 'react';

import {
  Body,
  Button,
  Container,
  Font,
  Head,
  Hr,
  Html,
  Preview,
  Section,
  Tailwind,
  Text,
} from '@react-email/components';

interface EmailVerificationEmailProps {
  recipientName?: string;
  verificationLink: string;
}

export const EmailVerificationEmail = ({
  recipientName = 'usuário',
  verificationLink,
}: EmailVerificationEmailProps) => {
  return (
    <Html>
      <Head>
        <Font
          fontFamily="Roboto"
          fallbackFontFamily="Verdana"
          webFont={{
            url: 'https://fonts.gstatic.com/s/roboto/v27/KFOmCnqEu92Fr1Mu4mxKKTU1Kg.woff2',
            format: 'woff2',
          }}
          fontWeight={400}
          fontStyle="normal"
        />
      </Head>
      <Tailwind>
        <Body>
          <Preview>Confirme seu e-mail no Cold Monitor</Preview>
          <Container className="px-2">
            <Section className="px-12">
              <Text className="text-2xl text-center font-bold text-blue-600">
                Cold Monitor
              </Text>
              <Text className="text-xl text-center text-gray-800">
                Confirme seu e-mail
              </Text>
              <Hr className="border-[#e6ebf1] my-5" />
              <Text className="text-slate-600 text-base leading-6 text-left">
                Olá {recipientName},
              </Text>
              <Text className="text-slate-600 text-base leading-6 text-left">
                Confirme que este endereço é seu para aceitar convites de
                organizações. O link vale por 24 horas.
              </Text>
              <Button
                className="bg-blue-600 rounded text-white text-base font-bold no-underline text-center block w-full p-2.5"
                href={verificationLink}
              >
                Confirmar e-mail
              </Button>
              <Text className="text-slate-600 text-sm leading-6 text-left mt-5">
                Se o botão acima não funcionar, copie e cole este link no
                navegador:
              </Text>
              <Text className="text-blue-600 text-sm leading-6 break-all text-left">
                {verificationLink}
              </Text>
              <Text className="text-slate-600 text-sm leading-6 text-left">
                Se você não criou uma conta no Cold Monitor, ignore este e-mail.
              </Text>
            </Section>
          </Container>
        </Body>
      </Tailwind>
    </Html>
  );
};

EmailVerificationEmail.PreviewProps = {
  recipientName: 'Maria',
  verificationLink: 'http://localhost:3000/auth/verify-email?code=example',
} as EmailVerificationEmailProps;

export default EmailVerificationEmail;
