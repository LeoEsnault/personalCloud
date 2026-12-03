import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { DiskModule } from './diskManagement/disk.module';
import { AuthModule } from './auth/auth.module';
import { ConfigModule } from '@nestjs/config';


@Module({
  imports: [ConfigModule.forRoot(), AuthModule, DiskModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
