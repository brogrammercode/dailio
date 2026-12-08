import {
  OperatorContextHttpModule,
  type OperatorContextHttpOptions,
} from "./operator-context-http.js";
import {
  WorkflowOperationsHttpModule,
  type WorkflowOperationsOptions,
} from "./workflow-operations-http.js";
import "reflect-metadata";
import { VersioningType } from "@nestjs/common";
import { HttpAdapterHost, NestFactory } from "@nestjs/core";
import { NodeAdapter, type NestNodeApplication } from "@nestjs/platform-node";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import {
  IdentityHttpModule,
  type IdentityHttpOptions,
} from "../identity/identity-http.js";
import {
  ProtectedCommandHttpModule,
  type ProtectedCommandHttpOptions,
} from "./protected-command-http.js";
import {
  RecordRelationsHttpModule,
  type RecordRelationsHttpOptions,
} from "./record-relations-http.js";
import { AppModule } from "./app.module.js";
import { HttpErrorFilter } from "./http-error.filter.js";
import {
  CustomerQrHttpModule,
  type CustomerQrOptions,
} from "./customer-qr-http.js";
import {
  RepresentativeConfigurationHttpModule,
  type RepresentativeConfigurationOptions,
} from "./representative-configuration-http.js";

export async function createApplication(
  identity?: IdentityHttpOptions,
  commands?: ProtectedCommandHttpOptions,
  recordRelations?: RecordRelationsHttpOptions,
  workflowOperations?: WorkflowOperationsOptions,
  operatorContext?: OperatorContextHttpOptions,
  customerQr?: CustomerQrOptions,
  representative?: RepresentativeConfigurationOptions,
): Promise<NestNodeApplication> {
  const app = await NestFactory.create<NestNodeApplication>(
    {
      module: AppModule,
      imports: [
        ...(operatorContext
          ? [OperatorContextHttpModule.register(operatorContext)]
          : []),
        ...(identity ? [IdentityHttpModule.register(identity)] : []),
        ...(customerQr ? [CustomerQrHttpModule.register(customerQr)] : []),
        ...(representative
          ? [RepresentativeConfigurationHttpModule.register(representative)]
          : []),
        ...(commands ? [ProtectedCommandHttpModule.register(commands)] : []),
        ...(workflowOperations
          ? [WorkflowOperationsHttpModule.register(workflowOperations)]
          : []),
        ...(recordRelations
          ? [RecordRelationsHttpModule.register(recordRelations)]
          : []),
      ],
    },
    new NodeAdapter(),
    {
      logger: false,
      abortOnError: false,
    },
  );
  app.enableVersioning({ type: VersioningType.URI });
  app.useGlobalFilters(new HttpErrorFilter(app.get(HttpAdapterHost)));

  const configuration = new DocumentBuilder()
    .setTitle("DAILIO OP API")
    .setVersion("1.0.0")
    .build();
  const spec = SwaggerModule.createDocument(app, configuration);
  SwaggerModule.setup("docs", app, spec, {
    ui: false,
    jsonDocumentUrl: "/openapi.json",
    raw: ["json"],
  });
  return app;
}
