import "reflect-metadata";
import { VersioningType } from "@nestjs/common";
import { HttpAdapterHost, NestFactory } from "@nestjs/core";
import { NodeAdapter, type NestNodeApplication } from "@nestjs/platform-node";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { AppModule } from "./app.module.js";
import { HttpErrorFilter } from "./http-error.filter.js";

export async function createApplication(): Promise<NestNodeApplication> {
  const app = await NestFactory.create<NestNodeApplication>(
    AppModule,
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
